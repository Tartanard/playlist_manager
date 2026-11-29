const crypto = require('crypto');
const userModel = require('../models/userModel');
const logger = require('../utils/logger');

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_URL = 'https://api.spotify.com/v1';
const PLATFORM = 'spotify';

// Refresh the access token when it expires in less than 5 minutes
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

// Web API paging (2026 Development Mode: 50 is the max for /playlists/{id}/items and /me/playlists)
const PAGE_LIMIT = 50;
// Safety net against a `next` loop (50 * 400 = 20 000 elements)
const MAX_PAGES = 400;

// 429 handling: Retry-After is not guaranteed, so wait a default delay when it is missing
const MAX_ATTEMPTS = 4;
const DEFAULT_RETRY_AFTER_S = 2;
// Never block a request longer than this: answer 429 instead
const MAX_RETRY_AFTER_S = 30;

// Market used on calls returning tracks (relinking + availability)
const MARKET = process.env.SPOTIFY_MARKET || 'from_token';

const SCOPES = [
    'playlist-read-private',
    'playlist-read-collaborative',
    'user-library-read',
    'user-read-email'
];

/**
 * Error carrying an HTTP status so the global error handler can answer properly.
 */
class SpotifyError extends Error {
    constructor(message, status = 502, code = 'spotify_error', extra = {}) {
        super(message);
        this.name = 'SpotifyError';
        this.status = status;
        this.code = code;
        Object.assign(this, extra);
    }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Parse a Retry-After header (seconds). Returns null when missing or unparsable.
 */
function parseRetryAfter(response) {
    const value = response.headers && typeof response.headers.get === 'function'
        ? response.headers.get('retry-after')
        : null;
    if (value === null || value === undefined || value === '') return null;
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** Map a Spotify playlist object (from /me/playlists) to our shape. */
function mapPlaylist(p) {
    // 2026: `items.total`; older responses: `tracks.total`
    const total = (p.items && p.items.total) ?? (p.tracks && p.tracks.total) ?? 0;
    return {
        externalId: p.id,
        name: p.name || '(untitled)',
        description: p.description || null,
        imageUrl: (Array.isArray(p.images) && p.images[0] && p.images[0].url) || null,
        trackCount: total,
        ownerId: (p.owner && p.owner.id) || null,
        ownerName: (p.owner && (p.owner.display_name || p.owner.id)) || null,
        collaborative: Boolean(p.collaborative),
        snapshotId: p.snapshot_id || null,
        externalUrl: (p.external_urls && p.external_urls.spotify) || null
    };
}

/**
 * Map one element of /playlists/{id}/items to a track, or null when it is not usable
 * (removed track, episode, local file without id).
 */
function mapPlaylistItem(entry) {
    if (!entry) return null;
    const t = entry.item ?? entry.track; // 2026: `item`; older responses: `track`
    if (!t || !t.id || t.is_local) return null;
    if (t.type && t.type !== 'track') return null;

    const images = (t.album && Array.isArray(t.album.images) && t.album.images) || [];
    const image = images[1] || images[0]; // ~300px when available
    return {
        externalId: t.id,
        title: t.name || '(untitled)',
        artist: (Array.isArray(t.artists) ? t.artists.map((a) => a && a.name).filter(Boolean) : []).join(', ') || 'Unknown artist',
        album: (t.album && t.album.name) || null,
        durationMs: Number.isFinite(t.duration_ms) ? t.duration_ms : null,
        imageUrl: (image && image.url) || null,
        externalUrl: (t.external_urls && t.external_urls.spotify) || null,
        isrc: (t.external_ids && t.external_ids.isrc) || null,
        addedAt: entry.added_at || null
    };
}

/**
 * Spotify OAuth 2.0 (Authorization Code + PKCE) and Web API access.
 * Configuration is read from the environment at call time (not at import time).
 */
class SpotifyService {
    constructor() {
        // userId -> Promise, to avoid refreshing the same user twice concurrently
        this.refreshInFlight = new Map();
        // overridable in tests
        this.sleep = sleep;
    }

    get clientId() {
        return process.env.SPOTIFY_CLIENT_ID;
    }

    get clientSecret() {
        return process.env.SPOTIFY_CLIENT_SECRET;
    }

    get redirectUri() {
        return (
            process.env.SPOTIFY_REDIRECT_URI ||
            'http://127.0.0.1:3001/api/auth/spotify/callback'
        );
    }

    assertConfigured() {
        if (!this.clientId) {
            throw new SpotifyError('SPOTIFY_CLIENT_ID is not configured', 500, 'not_configured');
        }
    }

    // ---------------------------------------------------------------- PKCE --

    /**
     * Random PKCE code_verifier: 128 chars from the unreserved URL alphabet.
     */
    generateCodeVerifier() {
        return crypto.randomBytes(96).toString('base64url'); // 96 bytes -> 128 chars
    }

    /**
     * code_challenge = BASE64URL(SHA256(code_verifier))
     */
    generateCodeChallenge(codeVerifier) {
        return crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    }

    /**
     * Random anti-CSRF `state` (16 random bytes, hex).
     */
    generateState() {
        return crypto.randomBytes(16).toString('hex');
    }

    // ------------------------------------------------------------ OAuth flow --

    /**
     * Build the Spotify authorization URL.
     * @param {string} state
     * @param {string} codeVerifier - the code_challenge is derived from it
     */
    generateAuthUrl(state, codeVerifier) {
        this.assertConfigured();

        const params = new URLSearchParams({
            response_type: 'code',
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            scope: SCOPES.join(' '),
            state,
            code_challenge: this.generateCodeChallenge(codeVerifier),
            code_challenge_method: 'S256'
        });

        return `${AUTHORIZE_URL}?${params.toString()}`;
    }

    /**
     * POST to the Spotify token endpoint (form-encoded).
     */
    async requestToken(body) {
        this.assertConfigured();

        const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };

        // PKCE does not need the secret, but we are a confidential client: send it when we have it.
        if (this.clientSecret) {
            const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
            headers.Authorization = `Basic ${basic}`;
        }

        let response;
        try {
            response = await fetch(TOKEN_URL, {
                method: 'POST',
                headers,
                body: new URLSearchParams({ client_id: this.clientId, ...body }).toString()
            });
        } catch (error) {
            throw new SpotifyError(`Could not reach Spotify: ${error.message}`, 502, 'network_error');
        }

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            // 400 invalid_grant: bad/expired/reused code or revoked refresh token
            const isClientError = response.status >= 400 && response.status < 500;
            throw new SpotifyError(
                data.error_description || data.error || `Spotify token endpoint returned ${response.status}`,
                isClientError ? 400 : 502,
                data.error || 'token_error'
            );
        }

        return data;
    }

    /**
     * Exchange the authorization code for tokens.
     * @returns {Promise<{accessToken: string, refreshToken: string, expiresIn: number, scope: string}>}
     */
    async exchangeCodeForTokens(code, codeVerifier) {
        const data = await this.requestToken({
            grant_type: 'authorization_code',
            code,
            redirect_uri: this.redirectUri,
            code_verifier: codeVerifier
        });

        return {
            accessToken: data.access_token,
            refreshToken: data.refresh_token,
            expiresIn: data.expires_in,
            scope: data.scope
        };
    }

    /**
     * Get a new access token from a refresh token.
     * Spotify may or may not return a new refresh token; if not, refreshToken is undefined
     * and the caller must keep the old one.
     */
    async refreshToken(refreshToken) {
        const data = await this.requestToken({
            grant_type: 'refresh_token',
            refresh_token: refreshToken
        });

        return {
            accessToken: data.access_token,
            refreshToken: data.refresh_token,
            expiresIn: data.expires_in,
            scope: data.scope
        };
    }

    /**
     * GET /v1/me
     * @returns {Promise<{id: string, email: string|undefined, displayName: string|null}>}
     */
    async getUserProfile(accessToken) {
        let response;
        try {
            response = await fetch(`${API_URL}/me`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });
        } catch (error) {
            throw new SpotifyError(`Could not reach Spotify: ${error.message}`, 502, 'network_error');
        }

        if (!response.ok) {
            throw new SpotifyError(
                `Spotify profile request failed (${response.status})`,
                response.status === 401 ? 401 : 502,
                'profile_error'
            );
        }

        const data = await response.json();
        return {
            id: data.id,
            email: data.email,
            displayName: data.display_name || null
        };
    }

    // ------------------------------------------------- Stored token handling --

    /**
     * Return a valid access token for the user, refreshing (and persisting) it
     * first if it expires in less than 5 minutes.
     * Throws a 401 SpotifyError (code `not_connected` / `reauth_required`) if the user
     * must log in with Spotify again.
     */
    async getValidAccessToken(userId) {
        const tokens = userModel.getTokens(userId, PLATFORM);

        if (!tokens) {
            throw new SpotifyError('Spotify account not connected', 401, 'not_connected');
        }

        const expiresAt = tokens.expiresAt ? new Date(tokens.expiresAt).getTime() : Infinity;
        if (expiresAt - Date.now() > REFRESH_MARGIN_MS) {
            return tokens.accessToken;
        }

        return this.refreshStoredToken(userId, tokens);
    }

    /**
     * Force a refresh of the stored token (deduplicated per user).
     * @returns {Promise<string>} the new access token
     */
    refreshStoredToken(userId, knownTokens) {
        if (this.refreshInFlight.has(userId)) {
            return this.refreshInFlight.get(userId);
        }

        const promise = (async () => {
            const tokens = knownTokens || userModel.getTokens(userId, PLATFORM);

            if (!tokens) {
                throw new SpotifyError('Spotify account not connected', 401, 'not_connected');
            }
            if (!tokens.refreshToken) {
                throw new SpotifyError('No refresh token stored, please reconnect Spotify', 401, 'reauth_required');
            }

            let fresh;
            try {
                fresh = await this.refreshToken(tokens.refreshToken);
            } catch (error) {
                if (error.code === 'invalid_grant') {
                    // Access was revoked by the user: tokens are useless now
                    userModel.deleteTokens(userId, PLATFORM);
                    throw new SpotifyError('Spotify access was revoked, please reconnect', 401, 'reauth_required');
                }
                throw error;
            }

            userModel.saveTokens(userId, PLATFORM, fresh);
            return fresh.accessToken;
        })().finally(() => this.refreshInFlight.delete(userId));

        this.refreshInFlight.set(userId, promise);
        return promise;
    }

    // ------------------------------------------------------------- Web API --

    /**
     * GET a Web API resource on behalf of a user.
     *  - `pathOrUrl`: '/me/playlists?limit=50' or an absolute `next` URL returned by Spotify
     *  - 401: the access token is refreshed once, then the call is retried
     *  - 429: waits Retry-After (or a default delay), at most MAX_ATTEMPTS attempts;
     *         a Retry-After above MAX_RETRY_AFTER_S is answered with a 429 right away
     *  - 403: SpotifyError 403 `forbidden` (e.g. playlist the user does not own)
     *  - 404: SpotifyError 404 `not_found`
     */
    async apiGet(userId, pathOrUrl) {
        const url = /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${API_URL}${pathOrUrl}`;
        if (!url.startsWith(`${API_URL}/`)) {
            // never send the user's token anywhere else
            throw new SpotifyError(`Refusing to call a non-Spotify URL: ${url}`, 502, 'invalid_url');
        }

        let accessToken = await this.getValidAccessToken(userId);
        let refreshed = false;

        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
            let response;
            try {
                response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
            } catch (error) {
                throw new SpotifyError(`Could not reach Spotify: ${error.message}`, 502, 'network_error');
            }

            if (response.ok) {
                return response.json();
            }

            const body = await response.json().catch(() => ({}));
            const apiMessage = body && body.error && body.error.message;

            if (response.status === 401 && !refreshed) {
                // Token revoked or expired early: refresh once (throws 401 reauth_required if revoked)
                refreshed = true;
                accessToken = await this.refreshStoredToken(userId);
                attempt -= 1; // the refresh does not count as a rate-limit attempt
                continue;
            }

            if (response.status === 401) {
                throw new SpotifyError('Spotify rejected the access token, please reconnect', 401, 'reauth_required');
            }

            if (response.status === 429) {
                const retryAfter = parseRetryAfter(response);
                const wait = retryAfter ?? DEFAULT_RETRY_AFTER_S * attempt;
                const quota = body && body.error && body.error.reason === 'QUOTA_EXCEEDED';

                if (quota || attempt === MAX_ATTEMPTS || wait > MAX_RETRY_AFTER_S) {
                    throw new SpotifyError(
                        quota ? 'Spotify API quota exceeded' : 'Spotify rate limit reached, please retry later',
                        429,
                        quota ? 'quota_exceeded' : 'rate_limited',
                        { retryAfter: retryAfter ?? null }
                    );
                }

                logger.warn(`[Spotify] 429 on ${url}, retrying in ${wait}s (attempt ${attempt}/${MAX_ATTEMPTS})`);
                await this.sleep(wait * 1000);
                continue;
            }

            if (response.status === 403) {
                throw new SpotifyError(apiMessage || 'Access to this Spotify resource is forbidden', 403, 'forbidden');
            }

            if (response.status === 404) {
                throw new SpotifyError(apiMessage || 'Spotify resource not found', 404, 'not_found');
            }

            throw new SpotifyError(
                `Spotify API error ${response.status}${apiMessage ? `: ${apiMessage}` : ''}`,
                502,
                'spotify_error'
            );
        }

        // not reachable: the loop either returns or throws
        throw new SpotifyError('Spotify request failed', 502, 'spotify_error');
    }

    /**
     * Follow `next` links and collect every `items` element (loop, not recursion).
     */
    async getAllPages(userId, firstPath) {
        const items = [];
        let next = firstPath;
        let pages = 0;

        while (next) {
            pages += 1;
            if (pages > MAX_PAGES) {
                logger.warn(`[Spotify] Stopped paging after ${MAX_PAGES} pages (${firstPath})`);
                break;
            }
            const page = await this.apiGet(userId, next);
            if (Array.isArray(page.items)) items.push(...page.items);
            next = page.next || null;
        }

        return items;
    }

    /** Spotify id of the connected user (GET /me). */
    async getCurrentUserId(userId) {
        const me = await this.apiGet(userId, '/me');
        return me.id;
    }

    /**
     * All playlists of the user (owned, collaborative and followed).
     * @returns {Promise<Array<ReturnType<typeof mapPlaylist>>>}
     */
    async getUserPlaylists(userId) {
        const items = await this.getAllPages(userId, `/me/playlists?limit=${PAGE_LIMIT}`);
        return items.filter((p) => p && p.id).map(mapPlaylist);
    }

    /**
     * All tracks of a playlist, in order.
     * In Development Mode the content is only readable for playlists the user owns or
     * collaborates on: a 403 is NOT an error here, it returns { accessible: false }.
     *
     * @returns {Promise<{accessible: boolean, tracks: Array, skipped: number}>}
     *   tracks[i].position is the index in the Spotify playlist (gaps where items were skipped)
     */
    async getPlaylistItems(userId, playlistId) {
        const params = new URLSearchParams({
            limit: String(PAGE_LIMIT),
            market: MARKET,
            additional_types: 'track'
        });

        let items;
        try {
            items = await this.getAllPages(
                userId,
                `/playlists/${encodeURIComponent(playlistId)}/items?${params.toString()}`
            );
        } catch (error) {
            if (error instanceof SpotifyError && error.status === 403) {
                return { accessible: false, tracks: [], skipped: 0 };
            }
            throw error;
        }

        const tracks = [];
        let skipped = 0;
        items.forEach((entry, index) => {
            const track = mapPlaylistItem(entry);
            if (track) tracks.push({ ...track, position: index });
            else skipped += 1;
        });

        return { accessible: true, tracks, skipped };
    }
}

const spotifyService = new SpotifyService();

module.exports = spotifyService;
module.exports.SpotifyService = SpotifyService;
module.exports.SpotifyError = SpotifyError;
module.exports.SCOPES = SCOPES;
module.exports.PLATFORM = PLATFORM;
module.exports.mapPlaylist = mapPlaylist;
module.exports.mapPlaylistItem = mapPlaylistItem;
