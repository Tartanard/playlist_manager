const { SoundCloudClient } = require('soundcloud-core');
const logger = require('../utils/logger');

/**
 * Reads public (or secret-link) SoundCloud playlists, and the playlists and likes of a public profile.
 *
 *  1. soundcloud-core, an UNOFFICIAL client: gives the tracks, but can break at any time
 *  2. fallback: the official oEmbed API, which only gives the name and cover (no track list)
 *
 * Nothing is stored here: see soundcloudLibrary.js (memory only).
 */

const TIMEOUT_MS = 30000;
const HOSTS = new Set(['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com']);
const SHORT_HOST = 'on.soundcloud.com'; // links shared by the mobile app
const API = 'https://api-v2.soundcloud.com'; // the web site's API (unofficial use)
const MAX_PAGES = 100; // SoundCloud often returns less than the page size asked
// first path segment of site pages that are not profiles
const NOT_PROFILES = new Set(['discover', 'search', 'stream', 'you', 'upload', 'charts', 'pages', 'settings', 'messages']);

class SoundCloudError extends Error {
    constructor(message, status, code) {
        super(message);
        this.name = 'SoundCloudError';
        this.status = status;
        this.code = code;
    }
}

const invalidUrl = () => new SoundCloudError(
    'Expected a SoundCloud profile (https://soundcloud.com/<user>) or playlist (.../<user>/sets/<playlist>) link',
    400, 'invalid_url'
);
const unavailable = () => new SoundCloudError(
    'SoundCloud could not be read right now. Please try again later.', 502, 'soundcloud_unavailable'
);

function parse(input) {
    try {
        const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
        if (url.protocol === 'https:' || url.protocol === 'http:') return url;
    } catch {
        // handled below
    }
    throw invalidUrl();
}

class SoundCloudService {
    constructor() {
        this.client = null;
        this.timeoutMs = TIMEOUT_MS;
    }

    createClient() {
        return new SoundCloudClient();
    }

    /**
     * Validate a link typed by the user and rebuild it from its parts, so that only
     * https://soundcloud.com/<user> or .../<user>/sets/<playlist>[/s-<secret>] is ever requested.
     * @returns {Promise<{kind: 'profile'|'playlist', url: string}>}
     */
    async normalizeUrl(input) {
        if (typeof input !== 'string' || !input.trim() || input.length > 500) throw invalidUrl();
        let url = parse(input.trim());

        if (url.hostname === SHORT_HOST) {
            let response;
            try {
                response = await fetch(`https://${SHORT_HOST}${url.pathname}`, {
                    redirect: 'manual',
                    signal: AbortSignal.timeout(this.timeoutMs)
                });
            } catch {
                throw unavailable();
            }
            const location = response.headers.get('location');
            if (!location) throw invalidUrl();
            url = parse(location);
        }

        const parts = url.pathname.split('/').filter(Boolean);
        if (!HOSTS.has(url.hostname) || !parts.length || NOT_PROFILES.has(parts[0])) throw invalidUrl();

        // /<user>/sets is the playlists tab of a profile
        if (parts.length === 1 || (parts.length === 2 && parts[1] === 'sets')) {
            return { kind: 'profile', url: `https://soundcloud.com/${parts[0]}` };
        }
        const isSet = parts[1] === 'sets'
            && (parts.length === 3 || (parts.length === 4 && parts[3].startsWith('s-')));
        if (!isSet) throw invalidUrl();

        return { kind: 'playlist', url: `https://soundcloud.com/${parts.join('/')}` };
    }

    /** GET on the web API, with the client_id the library reads from the site */
    async apiGet(url) {
        if (!this.client) this.client = this.createClient();
        const target = new URL(url, API);
        if (target.origin !== API) throw new Error(`Unexpected API address ${target.origin}`);
        target.searchParams.set('client_id', await this.client.getClientId());
        const response = await fetch(target, { signal: AbortSignal.timeout(this.timeoutMs) });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`API answered ${response.status}`);
        return response.json();
    }

    /** Every element of a paginated collection */
    async apiCollection(path) {
        const items = [];
        let next = path;
        for (let page = 0; next && page < MAX_PAGES; page += 1) {
            const data = await this.apiGet(next);
            if (!data) throw new Error('Collection not found');
            items.push(...data.collection);
            next = data.next_href;
        }
        if (next) logger.warn(`[SoundCloud] Collection cut after ${items.length} elements`);
        return items;
    }

    /** Two attempts, as in getPlaylist(): the client_id may have expired */
    async withRetry(label, read) {
        for (let attempt = 1; attempt <= 2; attempt += 1) {
            try {
                return await read();
            } catch (error) {
                if (error instanceof SoundCloudError) throw error;
                this.client = null;
                logger.warn(`[SoundCloud] ${label} read failed (attempt ${attempt}): ${error.message}`);
            }
        }
        throw unavailable();
    }

    /**
     * Public content of a profile: its playlists (created, then liked) and its liked tracks.
     * Playlists are only described: their tracks are read with getPlaylist().
     * @param {string} url - a profile URL returned by normalizeUrl()
     * @returns {Promise<{id: number, name: string, playlists: Array, likes: Array}>}
     */
    getProfile(url) {
        return this.withRetry('Profile', () => this.readProfile(url));
    }

    /** @returns {Promise<Array>} liked tracks of a SoundCloud user, most recently liked first */
    getLikes(soundcloudUserId) {
        return this.withRetry('Likes', () => this.readLikes(soundcloudUserId));
    }

    async readLikes(soundcloudUserId) {
        const items = await this.apiCollection(`/users/${soundcloudUserId}/track_likes?limit=200&linked_partitioning=1`);
        return items
            .filter((like) => like.track?.title)
            .map(({ track, created_at: likedAt }, position) => ({
                externalId: String(track.id),
                title: track.title,
                artist: track.user?.username || 'Unknown',
                album: null,
                durationMs: track.duration ?? null,
                imageUrl: (track.artwork_url || track.user?.avatar_url)?.replace('-large.', '-t500x500.') ?? null,
                externalUrl: track.permalink_url ?? null,
                isrc: track.publisher_metadata?.isrc || null,
                position,
                addedAt: likedAt ?? null
            }));
    }

    async readProfile(url) {
        const user = await this.apiGet(`/resolve?${new URLSearchParams({ url })}`);
        if (user?.kind !== 'user') {
            throw new SoundCloudError('Profile not found on SoundCloud', 404, 'soundcloud_not_found');
        }

        const query = 'limit=50&linked_partitioning=1';
        const own = await this.apiCollection(`/users/${user.id}/playlists_without_albums?${query}`);
        const liked = await this.apiCollection(`/users/${user.id}/playlist_likes?${query}`);

        const playlists = new Map();
        for (const p of [...own, ...liked.map((like) => like.playlist)]) {
            if (!p?.permalink_url || playlists.has(String(p.id))) continue;
            const image = p.artwork_url || p.tracks?.[0]?.artwork_url || p.user?.avatar_url;
            playlists.set(String(p.id), {
                externalId: String(p.id),
                name: p.title,
                description: p.description ?? null,
                imageUrl: image?.replace('-large.', '-t500x500.') ?? null,
                trackCount: p.track_count ?? 0,
                ownerName: p.user?.username ?? null,
                isOwner: p.user?.id === user.id,
                externalUrl: p.permalink_url
            });
        }
        return {
            id: user.id,
            name: user.username,
            playlists: [...playlists.values()],
            likes: await this.readLikes(user.id)
        };
    }

    /**
     * @param {string} url - a URL returned by normalizeUrl()
     * @returns {Promise<{accessible: boolean, playlist: Object, tracks: Array}>}
     *   accessible=false: the track list could not be read (oEmbed fallback)
     */
    async getPlaylist(url) {
        // Two attempts: the client keeps its client_id, which expires, so retry with a new one
        for (let attempt = 1; attempt <= 2; attempt += 1) {
            try {
                return await this.readWithLibrary(url);
            } catch (error) {
                this.client = null;
                logger.warn(`[SoundCloud] Unofficial API failed (attempt ${attempt}): ${error.message}`);
            }
        }
        return this.readWithOembed(url);
    }

    async readWithLibrary(url) {
        if (!this.client) this.client = this.createClient();

        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('timeout')), this.timeoutMs);
        });
        let data;
        try {
            data = await Promise.race([this.client.getPlaylist({ url, limit: 'max' }), timeout]);
        } finally {
            clearTimeout(timer);
        }

        // Tracks the API could not resolve (deleted, private, geo-blocked) come back without a title
        const tracks = data.tracks
            .map((t, position) => ({ t, position }))
            .filter(({ t }) => t.title)
            .map(({ t, position }) => ({
                externalId: String(t.id),
                title: t.title,
                artist: t.artist?.username || 'Unknown',
                album: null,
                durationMs: t.duration ?? null,
                imageUrl: t.artworkUrl ?? null,
                externalUrl: t.permalinkUrl ?? null,
                isrc: null,
                position,
                addedAt: null
            }));

        return {
            accessible: true,
            playlist: {
                externalId: String(data.id),
                name: data.title,
                description: data.description ?? null,
                imageUrl: data.artworkUrl ?? null,
                trackCount: data.trackCount ?? tracks.length,
                ownerName: data.curator?.username ?? null,
                externalUrl: url
            },
            tracks
        };
    }

    async readWithOembed(url) {
        let response;
        let data;
        try {
            response = await fetch(`https://soundcloud.com/oembed?${new URLSearchParams({ format: 'json', url })}`, {
                signal: AbortSignal.timeout(this.timeoutMs)
            });
            if (response.ok) data = await response.json();
        } catch {
            throw unavailable();
        }

        if (response.status === 404 || response.status === 403) {
            throw new SoundCloudError('Playlist not found on SoundCloud, or it is private', 404, 'soundcloud_not_found');
        }

        // The embed code is the only place where oEmbed gives the playlist id
        const id = data?.html?.match(/[^-]playlists(?:%2F|%3A|\/|:)(\d+)/i)?.[1];
        if (!id) throw unavailable();

        return {
            accessible: false,
            playlist: {
                externalId: id,
                name: data.title,
                description: data.description ?? null,
                imageUrl: data.thumbnail_url ?? null,
                trackCount: 0,
                ownerName: data.author_name ?? null,
                externalUrl: url
            },
            tracks: []
        };
    }
}

module.exports = new SoundCloudService();
module.exports.SoundCloudError = SoundCloudError;
