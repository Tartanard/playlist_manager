require('../helpers/env');
const { createFakeSpotify, playlist, trackItem, jsonResponse } = require('../helpers/fakeSpotify');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const userModel = require('../../src/models/userModel');
const spotifyService = require('../../src/services/spotifyService');

let fake;
let userId;

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec('DELETE FROM oauth_tokens; DELETE FROM users;');
    userId = userModel.createUser('me@example.com', 'Me');
    userModel.saveTokens(userId, 'spotify', { accessToken: 'ACCESS', refreshToken: 'REFRESH', expiresIn: 3600 });
    fake = createFakeSpotify();
    global.fetch = fake.fetch;
    spotifyService.sleep = jest.fn(async () => {});
});

afterAll(() => {
    delete global.fetch;
    jest.restoreAllMocks();
});

const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

describe('getUserPlaylists', () => {
    test('follows `next` over several pages (120 playlists, 50 per page)', async () => {
        fake.state.playlists = range(120, (i) => playlist(`p${i}`, { total: i }));

        const playlists = await spotifyService.getUserPlaylists(userId);

        expect(playlists).toHaveLength(120);
        expect(fake.state.calls.filter((u) => u.includes('/me/playlists'))).toHaveLength(3);
        expect(fake.state.calls[0]).toContain('limit=50');
        expect(playlists[119]).toMatchObject({
            externalId: 'p119',
            trackCount: 119,
            ownerId: 'sp-me',
            ownerName: 'Me',
            imageUrl: 'https://img/p119.jpg',
            snapshotId: 'snap-1'
        });
    });

    test('sends the bearer token of the user', async () => {
        await spotifyService.getUserPlaylists(userId);
        expect(fake.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer ACCESS');
    });

    test('supports the legacy `tracks.total` and null images', async () => {
        const p = { ...playlist('old'), items: undefined, tracks: { total: 7 }, images: null };
        fake.state.playlists = [p];
        const [mapped] = await spotifyService.getUserPlaylists(userId);
        expect(mapped.trackCount).toBe(7);
        expect(mapped.imageUrl).toBeNull();
    });
});

describe('getPlaylistItems', () => {
    test('paginates /items (120 tracks) with market + limit 50', async () => {
        fake.state.items.p1 = range(120, (i) => trackItem(`t${i}`));

        const result = await spotifyService.getPlaylistItems(userId, 'p1');

        expect(result.accessible).toBe(true);
        expect(result.tracks).toHaveLength(120);
        expect(result.tracks[42]).toMatchObject({ externalId: 't42', position: 42, isrc: 'ISRCt42' });
        const urls = fake.state.calls.filter((u) => u.includes('/items'));
        expect(urls).toHaveLength(3);
        expect(urls[0]).toMatch(/limit=50/);
        expect(urls[0]).toMatch(/market=/);
        expect(urls.every((u) => !u.includes('/tracks'))).toBe(true);
    });

    test('maps the track fields', async () => {
        fake.state.items.p1 = [trackItem('t1')];
        const { tracks } = await spotifyService.getPlaylistItems(userId, 'p1');
        expect(tracks[0]).toEqual({
            externalId: 't1',
            title: 'Track t1',
            artist: 'Artist A, Artist B',
            album: 'Album',
            durationMs: 200000,
            imageUrl: 'medium',
            externalUrl: 'https://open.spotify.com/track/t1',
            isrc: 'ISRCt1',
            addedAt: '2026-01-01T00:00:00Z',
            position: 0
        });
    });

    test('skips null items, episodes and local files, keeps positions', async () => {
        const local = trackItem('x');
        local.item.id = null;
        local.item.is_local = true;
        const episode = trackItem('ep');
        episode.item.type = 'episode';

        fake.state.items.p1 = [trackItem('a'), { item: null }, episode, local, trackItem('b', { legacy: true })];

        const { tracks, skipped } = await spotifyService.getPlaylistItems(userId, 'p1');
        expect(tracks.map((t) => [t.externalId, t.position])).toEqual([['a', 0], ['b', 4]]);
        expect(skipped).toBe(3);
    });

    test('a track without ISRC gets isrc null', async () => {
        fake.state.items.p1 = [trackItem('a', { isrc: null })];
        const { tracks } = await spotifyService.getPlaylistItems(userId, 'p1');
        expect(tracks[0].isrc).toBeNull();
    });

    test('empty playlist', async () => {
        fake.state.items.p1 = [];
        expect(await spotifyService.getPlaylistItems(userId, 'p1')).toEqual({ accessible: true, tracks: [], skipped: 0 });
    });

    test('403 (playlist not owned in Development Mode) -> accessible: false, not an error', async () => {
        fake.state.items.p1 = 403;
        expect(await spotifyService.getPlaylistItems(userId, 'p1')).toEqual({ accessible: false, tracks: [], skipped: 0 });
    });

    test('404 is an error', async () => {
        fake.state.items.p1 = 404;
        await expect(spotifyService.getPlaylistItems(userId, 'p1')).rejects.toMatchObject({ status: 404, code: 'not_found' });
    });
});

describe('apiGet: rate limits and errors', () => {
    const tooMany = (headers = {}, body = {}) => () => jsonResponse(body, 429, headers);

    test('429 with Retry-After: waits that long then retries', async () => {
        fake.state.queue.push(tooMany({ 'Retry-After': '3' }));
        const me = await spotifyService.apiGet(userId, '/me');
        expect(me.id).toBe('sp-me');
        expect(spotifyService.sleep).toHaveBeenCalledWith(3000);
    });

    test('429 without Retry-After: waits a default delay', async () => {
        fake.state.queue.push(tooMany());
        await spotifyService.apiGet(userId, '/me');
        expect(spotifyService.sleep).toHaveBeenCalledWith(2000);
    });

    test('429 repeated: gives up after 4 attempts with a 429 rate_limited', async () => {
        for (let i = 0; i < 4; i += 1) fake.state.queue.push(tooMany({ 'Retry-After': '1' }));
        await expect(spotifyService.apiGet(userId, '/me')).rejects.toMatchObject({
            status: 429,
            code: 'rate_limited',
            retryAfter: 1
        });
        expect(spotifyService.sleep).toHaveBeenCalledTimes(3);
    });

    test('429 with a long Retry-After: answers 429 right away (no long blocking)', async () => {
        fake.state.queue.push(tooMany({ 'Retry-After': '600' }));
        await expect(spotifyService.apiGet(userId, '/me')).rejects.toMatchObject({ status: 429, retryAfter: 600 });
        expect(spotifyService.sleep).not.toHaveBeenCalled();
    });

    test('429 QUOTA_EXCEEDED: no retry', async () => {
        fake.state.queue.push(tooMany({}, { error: { status: 429, reason: 'QUOTA_EXCEEDED' } }));
        await expect(spotifyService.apiGet(userId, '/me')).rejects.toMatchObject({ status: 429, code: 'quota_exceeded' });
        expect(spotifyService.sleep).not.toHaveBeenCalled();
    });

    test('401: refreshes the token once and retries with the new one', async () => {
        fake.state.queue.push(() => jsonResponse({ error: { status: 401 } }, 401));
        const me = await spotifyService.apiGet(userId, '/me');
        expect(me.id).toBe('sp-me');
        const lastCall = fake.fetch.mock.calls[fake.fetch.mock.calls.length - 1];
        expect(lastCall[1].headers.Authorization).toBe('Bearer NEW-ACCESS');
        expect(userModel.getTokens(userId, 'spotify').accessToken).toBe('NEW-ACCESS');
    });

    test('401 again after the refresh -> 401 reauth_required', async () => {
        fake.state.queue.push(() => jsonResponse({}, 401));
        fake.state.queue.push(() => jsonResponse({ access_token: 'NEW', expires_in: 3600 }));
        fake.state.queue.push(() => jsonResponse({}, 401));
        await expect(spotifyService.apiGet(userId, '/me')).rejects.toMatchObject({ status: 401, code: 'reauth_required' });
    });

    test('access revoked (refresh -> invalid_grant): 401 reauth_required and tokens deleted', async () => {
        fake.state.queue.push(() => jsonResponse({}, 401));
        fake.state.tokenResponse = () => jsonResponse({ error: 'invalid_grant' }, 400);
        await expect(spotifyService.apiGet(userId, '/me')).rejects.toMatchObject({ status: 401, code: 'reauth_required' });
        expect(userModel.getTokens(userId, 'spotify')).toBeNull();
    });

    test('Spotify 5xx -> 502', async () => {
        fake.state.queue.push(() => jsonResponse({ error: { message: 'boom' } }, 503));
        await expect(spotifyService.apiGet(userId, '/me')).rejects.toMatchObject({ status: 502, code: 'spotify_error' });
    });

    test('never sends the token to a non-Spotify `next` URL', async () => {
        await expect(spotifyService.apiGet(userId, 'https://evil.example/v1/me')).rejects.toMatchObject({
            code: 'invalid_url'
        });
        expect(fake.fetch).not.toHaveBeenCalled();
    });
});
