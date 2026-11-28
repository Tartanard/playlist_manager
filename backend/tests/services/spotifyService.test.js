require('../helpers/env');
const { jsonResponse } = require('../helpers/fetchMock');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const userModel = require('../../src/models/userModel');
const spotifyService = require('../../src/services/spotifyService');
const { SCOPES, SpotifyError } = spotifyService;

beforeAll(() => initDatabase());

beforeEach(() => {
    db.exec('DELETE FROM oauth_tokens; DELETE FROM users;');
    global.fetch = jest.fn();
});

afterAll(() => {
    delete global.fetch;
});

describe('PKCE helpers', () => {
    test('code_verifier is 128 URL-safe chars and random', () => {
        const a = spotifyService.generateCodeVerifier();
        const b = spotifyService.generateCodeVerifier();
        expect(a).toHaveLength(128);
        expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(a).not.toBe(b);
    });

    test('code_challenge = BASE64URL(SHA256(verifier))', () => {
        const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
        // Reference vector from RFC 7636 appendix B
        expect(spotifyService.generateCodeChallenge(verifier)).toBe(
            'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
        );
    });

    test('state is 16 random bytes in hex', () => {
        const s = spotifyService.generateState();
        expect(s).toMatch(/^[0-9a-f]{32}$/);
        expect(s).not.toBe(spotifyService.generateState());
    });
});

describe('generateAuthUrl', () => {
    test('contains all required OAuth + PKCE parameters', () => {
        const verifier = spotifyService.generateCodeVerifier();
        const url = new URL(spotifyService.generateAuthUrl('my-state', verifier));

        expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
        expect(url.searchParams.get('response_type')).toBe('code');
        expect(url.searchParams.get('client_id')).toBe('test-client-id');
        expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/api/auth/spotify/callback');
        expect(url.searchParams.get('scope')).toBe(SCOPES.join(' '));
        expect(url.searchParams.get('state')).toBe('my-state');
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(url.searchParams.get('code_challenge')).toBe(spotifyService.generateCodeChallenge(verifier));
    });

    test('never leaks the code_verifier or the client secret', () => {
        const verifier = spotifyService.generateCodeVerifier();
        const url = spotifyService.generateAuthUrl('s', verifier);
        expect(url).not.toContain(verifier);
        expect(url).not.toContain('test-client-secret');
    });

    test('requests the scopes required by the project', () => {
        expect(SCOPES).toEqual([
            'playlist-read-private',
            'playlist-read-collaborative',
            'user-library-read',
            'user-read-email'
        ]);
    });
});

describe('exchangeCodeForTokens', () => {
    test('posts code + code_verifier and maps the response', async () => {
        global.fetch.mockResolvedValue(
            jsonResponse({ access_token: 'AT', refresh_token: 'RT', expires_in: 3600, scope: 'a b' })
        );

        const tokens = await spotifyService.exchangeCodeForTokens('the-code', 'the-verifier');

        expect(tokens).toEqual({ accessToken: 'AT', refreshToken: 'RT', expiresIn: 3600, scope: 'a b' });

        const [url, options] = global.fetch.mock.calls[0];
        expect(url).toBe('https://accounts.spotify.com/api/token');
        expect(options.method).toBe('POST');
        const body = new URLSearchParams(options.body);
        expect(body.get('grant_type')).toBe('authorization_code');
        expect(body.get('code')).toBe('the-code');
        expect(body.get('code_verifier')).toBe('the-verifier');
        expect(body.get('redirect_uri')).toBe('http://localhost:3000/api/auth/spotify/callback');
        expect(body.get('client_id')).toBe('test-client-id');
        expect(body.get('client_secret')).toBeNull(); // secret goes in the Basic header only
        expect(options.headers.Authorization).toBe(
            `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`
        );
    });

    test('invalid code -> 400 SpotifyError with Spotify error code', async () => {
        global.fetch.mockResolvedValue(
            jsonResponse({ error: 'invalid_grant', error_description: 'Invalid authorization code' }, 400)
        );

        await expect(spotifyService.exchangeCodeForTokens('bad', 'v')).rejects.toMatchObject({
            name: 'SpotifyError',
            status: 400,
            code: 'invalid_grant',
            message: 'Invalid authorization code'
        });
    });

    test('Spotify outage -> 502', async () => {
        global.fetch.mockResolvedValue(jsonResponse({}, 503));
        await expect(spotifyService.exchangeCodeForTokens('c', 'v')).rejects.toMatchObject({ status: 502 });
    });

    test('network failure -> 502', async () => {
        global.fetch.mockRejectedValue(new Error('ECONNRESET'));
        await expect(spotifyService.exchangeCodeForTokens('c', 'v')).rejects.toMatchObject({
            status: 502,
            code: 'network_error'
        });
    });
});

describe('refreshToken', () => {
    test('posts the refresh token and returns the new access token', async () => {
        global.fetch.mockResolvedValue(jsonResponse({ access_token: 'NEW', expires_in: 3600 }));

        const tokens = await spotifyService.refreshToken('RT');

        expect(tokens.accessToken).toBe('NEW');
        expect(tokens.refreshToken).toBeUndefined(); // Spotify did not rotate it
        const body = new URLSearchParams(global.fetch.mock.calls[0][1].body);
        expect(body.get('grant_type')).toBe('refresh_token');
        expect(body.get('refresh_token')).toBe('RT');
    });
});

describe('getUserProfile', () => {
    test('calls /v1/me with the bearer token', async () => {
        global.fetch.mockResolvedValue(
            jsonResponse({ id: 'spotify-user', email: 'me@example.com', display_name: 'Me' })
        );

        const profile = await spotifyService.getUserProfile('AT');

        expect(profile).toEqual({ id: 'spotify-user', email: 'me@example.com', displayName: 'Me' });
        const [url, options] = global.fetch.mock.calls[0];
        expect(url).toBe('https://api.spotify.com/v1/me');
        expect(options.headers.Authorization).toBe('Bearer AT');
    });

    test('expired/invalid access token -> 401', async () => {
        global.fetch.mockResolvedValue(jsonResponse({}, 401));
        await expect(spotifyService.getUserProfile('bad')).rejects.toMatchObject({ status: 401 });
    });
});

describe('getValidAccessToken (automatic refresh)', () => {
    function seedUser(expiresInSeconds, refreshToken = 'RT') {
        const userId = userModel.createUser('u@example.com', 'u');
        userModel.saveTokens(userId, 'spotify', {
            accessToken: 'OLD',
            refreshToken,
            expiresIn: expiresInSeconds
        });
        return userId;
    }

    test('returns the stored token when it is far from expiry (no network call)', async () => {
        const userId = seedUser(3600);
        await expect(spotifyService.getValidAccessToken(userId)).resolves.toBe('OLD');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('refreshes when it expires in less than 5 minutes and persists the result', async () => {
        const userId = seedUser(120);
        global.fetch.mockResolvedValue(jsonResponse({ access_token: 'NEW', expires_in: 3600 }));

        await expect(spotifyService.getValidAccessToken(userId)).resolves.toBe('NEW');

        const stored = userModel.getTokens(userId, 'spotify');
        expect(stored.accessToken).toBe('NEW');
        expect(stored.refreshToken).toBe('RT'); // old refresh token kept
        expect(stored.expired).toBe(false);
    });

    test('keeps a rotated refresh token when Spotify sends one', async () => {
        const userId = seedUser(10);
        global.fetch.mockResolvedValue(
            jsonResponse({ access_token: 'NEW', refresh_token: 'RT2', expires_in: 3600 })
        );

        await spotifyService.getValidAccessToken(userId);
        expect(userModel.getTokens(userId, 'spotify').refreshToken).toBe('RT2');
    });

    test('concurrent calls trigger a single refresh', async () => {
        const userId = seedUser(10);
        global.fetch.mockResolvedValue(jsonResponse({ access_token: 'NEW', expires_in: 3600 }));

        const results = await Promise.all([
            spotifyService.getValidAccessToken(userId),
            spotifyService.getValidAccessToken(userId),
            spotifyService.getValidAccessToken(userId)
        ]);

        expect(results).toEqual(['NEW', 'NEW', 'NEW']);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('revoked refresh token -> tokens deleted and 401 reauth_required', async () => {
        const userId = seedUser(10);
        global.fetch.mockResolvedValue(jsonResponse({ error: 'invalid_grant' }, 400));

        await expect(spotifyService.getValidAccessToken(userId)).rejects.toMatchObject({
            status: 401,
            code: 'reauth_required'
        });
        expect(userModel.getTokens(userId, 'spotify')).toBeNull();
    });

    test('no tokens -> 401 not_connected', async () => {
        await expect(spotifyService.getValidAccessToken(999)).rejects.toMatchObject({
            status: 401,
            code: 'not_connected'
        });
    });

    test('a Spotify outage during refresh keeps the stored tokens', async () => {
        const userId = seedUser(10);
        global.fetch.mockResolvedValue(jsonResponse({}, 500));

        await expect(spotifyService.getValidAccessToken(userId)).rejects.toBeInstanceOf(SpotifyError);
        expect(userModel.getTokens(userId, 'spotify')).not.toBeNull();
    });
});

describe('token storage', () => {
    test('tokens are encrypted at rest and decrypted on read', () => {
        const userId = userModel.createUser('enc@example.com', 'enc');
        userModel.saveTokens(userId, 'spotify', {
            accessToken: 'plain-access-token',
            refreshToken: 'plain-refresh-token',
            expiresIn: 3600,
            scope: 'user-read-email'
        });

        const row = db.prepare('SELECT * FROM oauth_tokens WHERE user_id = ?').get(userId);
        expect(row.access_token).not.toContain('plain-access-token');
        expect(row.refresh_token).not.toContain('plain-refresh-token');
        expect(row.access_token.split(':')).toHaveLength(3); // iv:authTag:data

        const tokens = userModel.getTokens(userId, 'spotify');
        expect(tokens).toMatchObject({
            accessToken: 'plain-access-token',
            refreshToken: 'plain-refresh-token',
            scope: 'user-read-email',
            expired: false
        });
    });

    test('saveTokens is an upsert (one row per user/platform)', () => {
        const userId = userModel.createUser('up@example.com', 'up');
        userModel.saveTokens(userId, 'spotify', { accessToken: 'a1', refreshToken: 'r1', expiresIn: 10 });
        userModel.saveTokens(userId, 'spotify', { accessToken: 'a2', refreshToken: 'r2', expiresIn: 10 });

        expect(db.prepare('SELECT COUNT(*) AS n FROM oauth_tokens').get().n).toBe(1);
        expect(userModel.getTokens(userId, 'spotify').accessToken).toBe('a2');
    });

    test('expired flag and deleteTokens', () => {
        const userId = userModel.createUser('exp@example.com', 'exp');
        userModel.saveTokens(userId, 'spotify', { accessToken: 'a', refreshToken: 'r', expiresIn: -10 });
        expect(userModel.getTokens(userId, 'spotify').expired).toBe(true);

        expect(userModel.deleteTokens(userId, 'spotify')).toBe(true);
        expect(userModel.deleteTokens(userId, 'spotify')).toBe(false);
        expect(userModel.getTokens(userId, 'spotify')).toBeNull();
    });

    test('a tampered ciphertext cannot be decrypted (GCM auth tag)', () => {
        const userId = userModel.createUser('tamper@example.com', 't');
        userModel.saveTokens(userId, 'spotify', { accessToken: 'secret', refreshToken: 'r', expiresIn: 10 });

        const row = db.prepare('SELECT access_token FROM oauth_tokens WHERE user_id = ?').get(userId);
        const [iv, tag, data] = row.access_token.split(':');
        const flipped = (data[0] === '0' ? '1' : '0') + data.slice(1);
        db.prepare('UPDATE oauth_tokens SET access_token = ? WHERE user_id = ?').run(
            `${iv}:${tag}:${flipped}`,
            userId
        );

        expect(() => userModel.getTokens(userId, 'spotify')).toThrow(/Decryption failed/);
    });

    describe('findOrCreateSpotifyUser', () => {
        const login = (spotifyId, email, username = 'Name') =>
            userModel.findOrCreateSpotifyUser({ spotifyId, email, username });

        test('same Spotify id -> same account, even when the email changed', () => {
            const first = login('sp-a', 'a-old@example.com', 'Old');
            const second = login('sp-a', 'a-new@example.com', 'New');

            expect(first.created).toBe(true);
            expect(second).toMatchObject({ id: first.id, created: false, email: 'a-new@example.com', username: 'New' });
        });

        test('an account created before Spotify ids is linked by its email', () => {
            const legacy = userModel.createUser('legacy@example.com', 'Legacy');
            const user = login('sp-legacy', 'legacy@example.com');

            expect(user).toMatchObject({ id: legacy, spotify_id: 'sp-legacy', created: false });
        });

        test('an account linked to another Spotify id is never taken over', () => {
            const owner = login('sp-owner', 'shared@example.com');
            const intruder = login('sp-intruder', 'shared@example.com');

            expect(intruder.id).not.toBe(owner.id);
            expect(intruder.email).toBeNull();
            expect(login('sp-intruder', 'shared@example.com').id).toBe(intruder.id);
            expect(userModel.findUserById(owner.id).spotify_id).toBe('sp-owner');
        });

        test('keeps the old email when the new one belongs to another account', () => {
            login('sp-b', 'taken@example.com');
            const user = login('sp-c', 'c@example.com');

            expect(login('sp-c', 'taken@example.com')).toMatchObject({ id: user.id, email: 'c@example.com' });
        });
    });
});
