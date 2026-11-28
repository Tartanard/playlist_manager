require('../helpers/env');
const request = require('supertest');
const { createFakeSpotify, playlist, trackItem, jsonResponse } = require('../helpers/fakeSpotify');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const spotifyService = require('../../src/services/spotifyService');

const SECRET = { 'x-internal-secret': 'test-internal-secret' };
const asUser = (id) => ({ ...SECRET, 'x-user-id': String(id) });

let fake;
let me;

const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

function connect(email) {
    const id = userModel.createUser(email, email);
    userModel.saveTokens(id, 'spotify', { accessToken: `AT-${id}`, refreshToken: `RT-${id}`, expiresIn: 3600 });
    return id;
}

const getList = (userId, query = '') => request(app).get(`/api/playlists/spotify${query}`).set(asUser(userId));
const getTracks = (userId, id, query = '') =>
    request(app).get(`/api/playlists/spotify/${id}/tracks${query}`).set(asUser(userId));

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec(`DELETE FROM playlist_tracks; DELETE FROM tracks; DELETE FROM playlists;
             DELETE FROM platform_syncs; DELETE FROM oauth_tokens; DELETE FROM users;`);
    me = connect('me@example.com');
    fake = createFakeSpotify();
    global.fetch = fake.fetch;
    spotifyService.sleep = jest.fn(async () => {});
});

afterAll(() => {
    delete global.fetch;
    jest.restoreAllMocks();
});

describe('authentication', () => {
    test('needs the internal secret and a user id', async () => {
        await request(app).get('/api/playlists/spotify').expect(401);
        await request(app).get('/api/playlists/spotify').set(SECRET).expect(401);
        await request(app).get('/api/playlists/spotify/p1/tracks').expect(401);
    });

    test('Spotify not connected -> 401 not_connected', async () => {
        userModel.deleteTokens(me, 'spotify');
        const res = await getList(me).expect(401);
        expect(res.body.code).toBe('not_connected');
        expect(fake.fetch).not.toHaveBeenCalled();
    });
});

describe('GET /api/playlists/spotify', () => {
    test('first call syncs from Spotify, next calls are served from the cache', async () => {
        fake.state.playlists = [playlist('p1', { total: 2 })];
        fake.state.items.p1 = [trackItem('t1'), trackItem('t2')];

        const first = await getList(me).expect(200);
        expect(first.body.synced).toBe(true);
        expect(first.body.lastSyncedAt).toEqual(expect.any(String));
        expect(first.body.playlists).toEqual([
            expect.objectContaining({
                id: 'p1',
                name: 'Playlist p1',
                trackCount: 2,
                storedTrackCount: 2,
                isOwner: true,
                accessible: true,
                imageUrl: 'https://img/p1.jpg'
            })
        ]);

        fake.fetch.mockClear();
        const second = await getList(me).expect(200);
        expect(second.body.synced).toBe(false);
        expect(second.body.playlists).toEqual(first.body.playlists);
        expect(fake.fetch).not.toHaveBeenCalled();
    });

    test('100+ playlists and 50+ tracks (pagination)', async () => {
        fake.state.playlists = range(130, (i) => playlist(`p${i}`, { total: i === 0 ? 75 : 0 }));
        fake.state.items.p0 = range(75, (i) => trackItem(`t${i}`));

        const res = await getList(me).expect(200);
        expect(res.body.playlists).toHaveLength(130);
        expect(res.body.playlists.find((p) => p.id === 'p0').storedTrackCount).toBe(75);
        expect(count('tracks')).toBe(75);
    });

    test('empty account: empty list, and it is not re-synced on every call', async () => {
        const res = await getList(me).expect(200);
        expect(res.body.playlists).toEqual([]);
        expect(res.body.synced).toBe(true);

        fake.fetch.mockClear();
        await getList(me).expect(200);
        expect(fake.fetch).not.toHaveBeenCalled();
    });

    test('empty playlist', async () => {
        fake.state.playlists = [playlist('p1')];
        fake.state.items.p1 = [];
        const res = await getList(me).expect(200);
        expect(res.body.playlists[0]).toMatchObject({ trackCount: 0, storedTrackCount: 0, accessible: true });
    });

    test('followed playlist (not owner, not collaborative): not accessible, content never requested', async () => {
        fake.state.playlists = [playlist('theirs', { owner: 'someone', total: 30 })];

        const res = await getList(me).expect(200);
        expect(res.body.playlists[0]).toMatchObject({ isOwner: false, accessible: false, trackCount: 30, ownerName: 'User someone' });
        expect(fake.itemCalls('theirs')).toBe(0);
    });

    test('collaborative playlist of someone else: content is fetched', async () => {
        fake.state.playlists = [playlist('collab', { owner: 'someone', collaborative: true, total: 1 })];
        fake.state.items.collab = [trackItem('t1')];

        const res = await getList(me).expect(200);
        expect(res.body.playlists[0]).toMatchObject({ collaborative: true, accessible: true, storedTrackCount: 1 });
    });

    test('owned playlist answering 403: marked not accessible, the sync goes on', async () => {
        fake.state.playlists = [playlist('a'), playlist('b', { total: 1 })];
        fake.state.items.a = 403;
        fake.state.items.b = [trackItem('t1')];

        const res = await getList(me).expect(200);
        const byId = Object.fromEntries(res.body.playlists.map((p) => [p.id, p]));
        expect(byId.a.accessible).toBe(false);
        expect(byId.b.accessible).toBe(true);
    });

    test('a track present twice in a playlist is stored once (first position)', async () => {
        fake.state.playlists = [playlist('p1', { total: 3 })];
        fake.state.items.p1 = [trackItem('t1'), trackItem('t2'), trackItem('t1')];

        const res = await getList(me).expect(200);
        expect(res.body.playlists[0]).toMatchObject({ trackCount: 3, storedTrackCount: 2 });
        const tracks = await getTracks(me, 'p1').expect(200);
        expect(tracks.body.tracks.map((t) => [t.id, t.position])).toEqual([['t1', 0], ['t2', 1]]);
    });

    test('refresh=true re-syncs without duplicates; unchanged snapshots are not re-fetched', async () => {
        fake.state.playlists = [playlist('p1', { total: 2 }), playlist('p2', { total: 1 })];
        fake.state.items.p1 = [trackItem('t1'), trackItem('t2')];
        fake.state.items.p2 = [trackItem('t3')];
        await getList(me).expect(200);

        // p2 changes on Spotify, p1 does not
        fake.state.playlists[1] = playlist('p2', { total: 2, snapshot: 'snap-2', name: 'Renamed' });
        fake.state.items.p2 = [trackItem('t3'), trackItem('t4')];
        fake.state.calls = [];

        const res = await getList(me, '?refresh=true').expect(200);
        expect(res.body.synced).toBe(true);
        expect(res.body.stats).toMatchObject({ playlists: 2, unchanged: 1, tracksFetched: 1 });
        expect(fake.itemCalls('p1')).toBe(0);
        expect(fake.itemCalls('p2')).toBe(1);

        expect(res.body.playlists.map((p) => [p.id, p.name, p.storedTrackCount])).toEqual([
            ['p1', 'Playlist p1', 2],
            ['p2', 'Renamed', 2]
        ]);
        expect(count('playlists')).toBe(2);
        expect(count('tracks')).toBe(4);
        expect(count('playlist_tracks')).toBe(4);
    });

    test('playlists deleted on Spotify are removed with their orphan tracks', async () => {
        fake.state.playlists = [playlist('p1', { total: 1 }), playlist('p2', { total: 1 })];
        fake.state.items.p1 = [trackItem('t1')];
        fake.state.items.p2 = [trackItem('t2')];
        await getList(me).expect(200);

        fake.state.playlists = [fake.state.playlists[0]];
        const res = await getList(me, '?refresh=true').expect(200);

        expect(res.body.playlists.map((p) => p.id)).toEqual(['p1']);
        expect(res.body.stats.removed).toBe(1);
        expect(db.prepare('SELECT external_id FROM tracks').all()).toEqual([{ external_id: 't1' }]);
    });

    test('ISRC: stored when present, null otherwise, never erased by a later response without it', async () => {
        fake.state.playlists = [playlist('p1'), playlist('p2')];
        fake.state.items.p1 = [trackItem('t1'), trackItem('t2', { isrc: null })];
        fake.state.items.p2 = [];
        await getList(me).expect(200);

        fake.state.playlists[1] = playlist('p2', { snapshot: 'snap-2' });
        fake.state.items.p2 = [trackItem('t1', { isrc: null })];
        await getList(me, '?refresh=true').expect(200);

        const isrc = Object.fromEntries(db.prepare('SELECT external_id, isrc FROM tracks').all().map((r) => [r.external_id, r.isrc]));
        expect(isrc).toEqual({ t1: 'ISRCt1', t2: null });
    });

    test('429 from Spotify -> 429 rate_limited with Retry-After', async () => {
        fake.state.queue.push(() => jsonResponse({}, 429, { 'Retry-After': '120' }));
        const res = await getList(me).expect(429);
        expect(res.body).toMatchObject({ code: 'rate_limited', retryAfter: 120 });
        expect(res.headers['retry-after']).toBe('120');
    });

    test('access revoked on Spotify -> 401 reauth_required', async () => {
        fake.state.queue.push(() => jsonResponse({}, 401), () => jsonResponse({}, 401));
        fake.state.tokenResponse = () => jsonResponse({ error: 'invalid_grant' }, 400);
        const res = await getList(me).expect(401);
        expect(res.body.code).toBe('reauth_required');
    });

    test('two concurrent refreshes share the same sync', async () => {
        fake.state.playlists = [playlist('p1')];
        fake.state.items.p1 = [];
        const { syncUserPlaylists } = require('../../src/services/spotifySyncService');
        const a = syncUserPlaylists(me);
        const b = syncUserPlaylists(me);
        expect(b).toBe(a);
        await a;
        expect(fake.state.calls.filter((u) => u.includes('/me/playlists'))).toHaveLength(1);
    });
});

describe('GET /api/playlists/spotify/:id/tracks', () => {
    beforeEach(async () => {
        fake.state.playlists = [playlist('p1', { total: 3 })];
        fake.state.items.p1 = [trackItem('t1'), trackItem('t2', { isrc: null }), trackItem('t3')];
        await getList(me).expect(200);
        fake.state.calls = [];
    });

    test('returns the cached tracks in order, without calling Spotify', async () => {
        const res = await getTracks(me, 'p1').expect(200);
        expect(res.body.playlist).toMatchObject({ id: 'p1', storedTrackCount: 3 });
        expect(res.body.tracks.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
        expect(res.body.tracks[0]).toMatchObject({ title: 'Track t1', artist: 'Artist A, Artist B', isrc: 'ISRCt1' });
        expect(res.body.tracks[1].isrc).toBeNull();
        expect(fake.state.calls).toHaveLength(0);
    });

    test('refresh=true re-fetches this playlist only', async () => {
        fake.state.items.p1 = [trackItem('t3')];
        const res = await getTracks(me, 'p1', '?refresh=true').expect(200);
        expect(res.body.tracks.map((t) => t.id)).toEqual(['t3']);
        expect(fake.itemCalls('p1')).toBe(1);
    });

    test('unknown playlist -> 404', async () => {
        const res = await getTracks(me, 'nope').expect(404);
        expect(res.body.code).toBe('playlist_not_found');
    });

    test("a user cannot read another user's playlist", async () => {
        const other = connect('other@example.com');
        const res = await getTracks(other, 'p1').expect(404);
        expect(res.body.code).toBe('playlist_not_found');
        expect(fake.state.calls).toHaveLength(0);
    });

    test('each user only sees their own playlists', async () => {
        const other = connect('other@example.com');
        fake.state.playlists = [playlist('q1', { owner: 'sp-me' })];
        fake.state.items.q1 = [];
        const res = await getList(other).expect(200);
        expect(res.body.playlists.map((p) => p.id)).toEqual(['q1']);
        const mine = await getList(me).expect(200);
        expect(mine.body.playlists.map((p) => p.id)).toEqual(['p1']);
    });
});
