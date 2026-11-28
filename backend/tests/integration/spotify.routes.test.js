require('../helpers/env');
const request = require('supertest');
const { jsonResponse } = require('../helpers/fetchMock');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const stateStore = require('../../src/utils/oauthStateStore');
const userModel = require('../../src/models/userModel');

const SECRET = { 'x-internal-secret': 'test-internal-secret' };
const asUser = (id) => ({ ...SECRET, 'x-user-id': String(id) });

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec('DELETE FROM oauth_tokens; DELETE FROM users;');
    stateStore.clear();
    global.fetch = jest.fn();
});

afterAll(() => {
    delete global.fetch;
    jest.restoreAllMocks();
});

/** Run /login and return { state, authUrl } */
async function startLogin() {
    const res = await request(app).get('/api/auth/spotify/login').set(SECRET).expect(200);
    return res.body;
}

function mockSpotifySuccess({ email = 'me@example.com', name = 'Me' } = {}) {
    global.fetch.mockImplementation(async (url) => {
        if (url === 'https://accounts.spotify.com/api/token') {
            return jsonResponse({
                access_token: 'ACCESS-TOKEN-123',
                refresh_token: 'REFRESH-TOKEN-456',
                expires_in: 3600,
                scope: 'playlist-read-private user-read-email'
            });
        }
        if (url === 'https://api.spotify.com/v1/me') {
            return jsonResponse({ id: 'sp123', email, display_name: name });
        }
        throw new Error(`Unexpected fetch ${url}`);
    });
}

describe('internal authentication', () => {
    test.each([
        ['GET', '/api/auth/spotify/login'],
        ['GET', '/api/auth/spotify/callback?code=x&state=y'],
        ['GET', '/api/auth/spotify/status'],
        ['POST', '/api/auth/spotify/refresh'],
        ['POST', '/api/auth/spotify/logout']
    ])('%s %s without secret -> 401', async (method, url) => {
        const res = await request(app)[method.toLowerCase()](url);
        expect(res.status).toBe(401);
    });

    test('wrong secret -> 401', async () => {
        await request(app)
            .get('/api/auth/spotify/login')
            .set('x-internal-secret', 'nope')
            .expect(401);
    });

    test('user routes also need a valid x-user-id', async () => {
        await request(app).get('/api/auth/spotify/status').set(SECRET).expect(401);
        await request(app).get('/api/auth/spotify/status').set(asUser('abc')).expect(401);
        await request(app).get('/api/auth/spotify/status').set(asUser('0')).expect(401);
    });

    test('fails closed when INTERNAL_API_SECRET is not configured', async () => {
        const saved = process.env.INTERNAL_API_SECRET;
        delete process.env.INTERNAL_API_SECRET;
        try {
            await request(app).get('/api/auth/spotify/login').set(SECRET).expect(503);
        } finally {
            process.env.INTERNAL_API_SECRET = saved;
        }
    });
});

describe('GET /api/auth/spotify/login', () => {
    test('returns a Spotify authorization URL with PKCE and a matching state', async () => {
        const { authUrl, state, success } = await startLogin();

        expect(success).toBe(true);
        const url = new URL(authUrl);
        expect(url.hostname).toBe('accounts.spotify.com');
        expect(url.searchParams.get('state')).toBe(state);
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(url.searchParams.get('code_challenge')).toBeTruthy();
        expect(stateStore.size()).toBe(1);
    });

    test('each login gets a different state', async () => {
        const a = await startLogin();
        const b = await startLogin();
        expect(a.state).not.toBe(b.state);
    });

    test('Spotify not configured -> 500 and nothing stored', async () => {
        const saved = process.env.SPOTIFY_CLIENT_ID;
        delete process.env.SPOTIFY_CLIENT_ID;
        try {
            await request(app).get('/api/auth/spotify/login').set(SECRET).expect(500);
            expect(stateStore.size()).toBe(0);
        } finally {
            process.env.SPOTIFY_CLIENT_ID = saved;
        }
    });
});

describe('GET /api/auth/spotify/callback', () => {
    test('full OAuth flow: login -> callback -> user + encrypted tokens', async () => {
        const { state, authUrl } = await startLogin();
        mockSpotifySuccess();

        const res = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'good-code', state })
            .set(SECRET)
            .expect(200);

        expect(res.body.success).toBe(true);
        expect(res.body.created).toBe(true);
        expect(res.body.user).toMatchObject({ email: 'me@example.com', username: 'Me' });

        // The code_verifier sent to Spotify must match the challenge in the authorization URL
        const spotifyService = require('../../src/services/spotifyService');
        const tokenCall = global.fetch.mock.calls.find((c) => c[0].endsWith('/api/token'));
        const sent = new URLSearchParams(tokenCall[1].body);
        expect(sent.get('code')).toBe('good-code');
        expect(spotifyService.generateCodeChallenge(sent.get('code_verifier'))).toBe(
            new URL(authUrl).searchParams.get('code_challenge')
        );

        // Tokens stored encrypted
        const row = db.prepare('SELECT * FROM oauth_tokens').get();
        expect(row.user_id).toBe(res.body.user.id);
        expect(row.platform).toBe('spotify');
        expect(row.access_token).not.toContain('ACCESS-TOKEN-123');
        expect(row.refresh_token).not.toContain('REFRESH-TOKEN-456');
        expect(JSON.stringify(row)).not.toContain('TOKEN');

        // ... and decryptable
        const tokens = userModel.getTokens(res.body.user.id, 'spotify');
        expect(tokens.accessToken).toBe('ACCESS-TOKEN-123');
        expect(tokens.refreshToken).toBe('REFRESH-TOKEN-456');
    });

    test('second login of the same Spotify account reuses the user', async () => {
        mockSpotifySuccess();

        const first = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'c1', state: (await startLogin()).state })
            .set(SECRET);
        const second = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'c2', state: (await startLogin()).state })
            .set(SECRET);

        expect(second.body.created).toBe(false);
        expect(second.body.user.id).toBe(first.body.user.id);
        expect(db.prepare('SELECT COUNT(*) AS n FROM users').get().n).toBe(1);
        expect(db.prepare('SELECT COUNT(*) AS n FROM oauth_tokens').get().n).toBe(1);
    });

    test('unknown state -> 400 and Spotify is never called', async () => {
        const res = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'x', state: 'forged-state' })
            .set(SECRET);

        expect(res.status).toBe(400);
        expect(res.body.code).toBe('invalid_state');
        expect(global.fetch).not.toHaveBeenCalled();
        expect(db.prepare('SELECT COUNT(*) AS n FROM oauth_tokens').get().n).toBe(0);
    });

    test('missing state -> 400', async () => {
        const res = await request(app).get('/api/auth/spotify/callback').query({ code: 'x' }).set(SECRET);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('invalid_state');
    });

    test('state is single-use (replay rejected)', async () => {
        const { state } = await startLogin();
        mockSpotifySuccess();

        await request(app).get('/api/auth/spotify/callback').query({ code: 'c', state }).set(SECRET).expect(200);
        const replay = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'c', state })
            .set(SECRET);

        expect(replay.status).toBe(400);
        expect(replay.body.code).toBe('invalid_state');
    });

    test('expired state -> 400', async () => {
        const { state } = await startLogin();
        const realNow = Date.now;
        Date.now = () => realNow() + stateStore.TTL_MS + 1000;
        try {
            const res = await request(app)
                .get('/api/auth/spotify/callback')
                .query({ code: 'c', state })
                .set(SECRET);
            expect(res.status).toBe(400);
            expect(res.body.code).toBe('invalid_state');
        } finally {
            Date.now = realNow;
        }
    });

    test('invalid code -> 400 and nothing stored', async () => {
        const { state } = await startLogin();
        global.fetch.mockResolvedValue(
            jsonResponse({ error: 'invalid_grant', error_description: 'Invalid authorization code' }, 400)
        );

        const res = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'bad-code', state })
            .set(SECRET);

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/Invalid authorization code/);
        expect(res.body.code).toBe('invalid_grant');
        expect(db.prepare('SELECT COUNT(*) AS n FROM oauth_tokens').get().n).toBe(0);
        expect(db.prepare('SELECT COUNT(*) AS n FROM users').get().n).toBe(0);
    });

    test('user denies consent (error=access_denied) -> 400 access_denied, state consumed', async () => {
        const { state } = await startLogin();

        const res = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ error: 'access_denied', state })
            .set(SECRET);

        expect(res.status).toBe(400);
        expect(res.body.code).toBe('access_denied');
        expect(stateStore.size()).toBe(0);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('valid state but missing code -> 400', async () => {
        const { state } = await startLogin();
        const res = await request(app).get('/api/auth/spotify/callback').query({ state }).set(SECRET);
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('missing_code');
    });

    test('profile without email falls back to a placeholder address', async () => {
        const { state } = await startLogin();
        mockSpotifySuccess({ email: null });

        const res = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'c', state })
            .set(SECRET)
            .expect(200);

        expect(res.body.user.email).toBe('sp123@spotify.invalid');
    });
});

describe('status / refresh / logout', () => {
    async function connect() {
        const { state } = await startLogin();
        mockSpotifySuccess();
        const res = await request(app)
            .get('/api/auth/spotify/callback')
            .query({ code: 'c', state })
            .set(SECRET)
            .expect(200);
        global.fetch.mockReset();
        return res.body.user.id;
    }

    test('status: not connected, then connected', async () => {
        const userId = userModel.createUser('nobody@example.com', 'n');
        const before = await request(app).get('/api/auth/spotify/status').set(asUser(userId)).expect(200);
        expect(before.body).toEqual({ connected: false });

        const connectedId = await connect();
        const after = await request(app).get('/api/auth/spotify/status').set(asUser(connectedId)).expect(200);
        expect(after.body.connected).toBe(true);
        expect(after.body.expiresAt).toBeTruthy();
    });

    test('status refreshes a token that is about to expire', async () => {
        const userId = await connect();
        // Make the token expire in 1 minute (< 5 min margin)
        userModel.saveTokens(userId, 'spotify', { accessToken: 'OLD', expiresIn: 60 });
        global.fetch.mockResolvedValue(jsonResponse({ access_token: 'FRESH', expires_in: 3600 }));

        const res = await request(app).get('/api/auth/spotify/status').set(asUser(userId)).expect(200);

        expect(res.body.connected).toBe(true);
        expect(userModel.getTokens(userId, 'spotify').accessToken).toBe('FRESH');
        // refresh token from the original login is preserved
        expect(userModel.getTokens(userId, 'spotify').refreshToken).toBe('REFRESH-TOKEN-456');
    });

    test('status reports disconnected when Spotify access was revoked', async () => {
        const userId = await connect();
        userModel.saveTokens(userId, 'spotify', { accessToken: 'OLD', expiresIn: 60 });
        global.fetch.mockResolvedValue(jsonResponse({ error: 'invalid_grant' }, 400));

        const res = await request(app).get('/api/auth/spotify/status').set(asUser(userId)).expect(200);
        expect(res.body).toEqual({ connected: false, reason: 'reauth_required' });
        expect(userModel.getTokens(userId, 'spotify')).toBeNull();
    });

    test('POST /refresh forces a refresh even when the token is still valid', async () => {
        const userId = await connect();
        global.fetch.mockResolvedValue(jsonResponse({ access_token: 'FORCED', expires_in: 3600 }));

        await request(app).post('/api/auth/spotify/refresh').set(asUser(userId)).expect(200);
        expect(userModel.getTokens(userId, 'spotify').accessToken).toBe('FORCED');
    });

    test('POST /refresh without a connection -> 401', async () => {
        const userId = userModel.createUser('x@example.com', 'x');
        const res = await request(app).post('/api/auth/spotify/refresh').set(asUser(userId));
        expect(res.status).toBe(401);
    });

    test('logout deletes the tokens (and only this user\'s)', async () => {
        const userId = await connect();
        const otherId = userModel.createUser('other@example.com', 'o');
        userModel.saveTokens(otherId, 'spotify', { accessToken: 'o', refreshToken: 'o', expiresIn: 3600 });

        const res = await request(app).post('/api/auth/spotify/logout').set(asUser(userId)).expect(200);

        expect(res.body).toEqual({ success: true, deleted: true });
        expect(userModel.getTokens(userId, 'spotify')).toBeNull();
        expect(userModel.getTokens(otherId, 'spotify')).not.toBeNull();

        // idempotent
        const again = await request(app).post('/api/auth/spotify/logout').set(asUser(userId)).expect(200);
        expect(again.body.deleted).toBe(false);
    });
});
