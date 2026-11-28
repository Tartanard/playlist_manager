require('../helpers/env');
const request = require('supertest');
const { jsonResponse } = require('../helpers/fetchMock');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const soundcloud = require('../../src/services/soundcloudService');
const library = require('../../src/services/soundcloudLibrary');

const PROFILE = 'https://soundcloud.com/me';
const SET = 'https://soundcloud.com/dj/sets/mix';
const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Playlists of the fake SoundCloud, as soundcloud-core getPlaylist() returns them */
let sets;
let web; // state of the fake web API
let read;
let me;
let other;

const set = (id, url, trackIds, extra = {}) => ({
    id,
    title: `Set ${id}`,
    description: null,
    trackCount: trackIds.length,
    artworkUrl: null,
    curator: { username: 'DJ' },
    url,
    tracks: trackIds.map((t) => t === null
        ? { id: 999, title: null, artist: null }
        : { id: t, title: `Song ${t}`, duration: 1000, artworkUrl: null,
            permalinkUrl: `https://soundcloud.com/a/${t}`, artist: { username: `Artist ${t}` } }),
    ...extra
});

const listed = (id) => ({
    id, title: sets[id].title, track_count: sets[id].trackCount, permalink_url: sets[id].url,
    user: { id: 7, username: 'Me' }
});

const like = (id) => ({
    created_at: `2026-01-${String(id).padStart(2, '0')}T00:00:00Z`,
    track: { id, title: `Liked ${id}`, duration: 2000, user: { username: 'Someone' },
        permalink_url: `https://soundcloud.com/s/${id}`, publisher_metadata: { isrc: `ISRC${id}` } }
});

async function fakeFetch(input) {
    const url = new URL(input);
    if (url.pathname === '/oembed') {
        return jsonResponse({
            title: 'Embed title', author_name: 'DJ',
            html: '<iframe src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Fplaylists%2F111"></iframe>'
        }, web.oembedStatus);
    }
    if (web.down) return jsonResponse({}, 500);
    expect(url.origin).toBe('https://api-v2.soundcloud.com');
    expect(url.searchParams.get('client_id')).toBe('CID');
    if (url.pathname === '/resolve') {
        return url.searchParams.get('url') === PROFILE
            ? jsonResponse({ kind: 'user', id: 7, username: 'Me' })
            : jsonResponse({}, 404);
    }
    if (url.pathname === '/users/7/playlists_without_albums') return jsonResponse({ collection: web.own.map(listed) });
    if (url.pathname === '/users/7/playlist_likes') {
        return jsonResponse({ collection: web.likedSets.map((id) => ({ playlist: listed(id) })) });
    }
    if (url.pathname === '/users/7/track_likes') {
        // two pages
        return url.searchParams.get('offset')
            ? jsonResponse({ collection: web.likes.slice(1).map(like) })
            : jsonResponse({
                collection: web.likes.slice(0, 1).map(like),
                next_href: 'https://api-v2.soundcloud.com/users/7/track_likes?offset=1'
            });
    }
    throw new Error(`Unexpected fetch ${url}`);
}

const add = (url, userId = me) => request(app).post('/api/playlists/soundcloud').set(asUser(userId)).send({ url });
const list = (query = '', userId = me) => request(app).get(`/api/playlists/soundcloud${query}`).set(asUser(userId));
const tracksOf = (id, query = '', userId = me) =>
    request(app).get(`/api/playlists/soundcloud/${id}/tracks${query}`).set(asUser(userId));
const remove = (id, userId = me) => request(app).delete(`/api/playlists/soundcloud/${id}`).set(asUser(userId));
const search = (query) => request(app).get(`/api/playlists/search?${query}`).set(asUser(me));
const ids = (res) => res.body.playlists.map((p) => p.id);

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec('DELETE FROM soundcloud_sources; DELETE FROM users;');
    me = userModel.createUser('me@example.com', 'me');
    other = userModel.createUser('other@example.com', 'other');
    sets = {
        111: set(111, SET, [1, null, 3]),
        222: set(222, 'https://soundcloud.com/me/sets/own', [4])
    };
    web = { own: [222], likedSets: [111], likes: [9, 8], down: false, oembedStatus: 200 };
    read = jest.fn(async ({ url }) => {
        const found = Object.values(sets).find((s) => url.startsWith(s.url));
        if (!found) throw new Error('not found');
        return found;
    });
    library.reset();
    soundcloud.client = null;
    soundcloud.createClient = () => ({ getPlaylist: read, getClientId: async () => 'CID' });
    global.fetch = jest.fn(fakeFetch);
});

afterAll(() => {
    delete global.fetch;
    jest.restoreAllMocks();
});

describe('link validation', () => {
    test.each([
        [' m.soundcloud.com/dj/sets/mix?si=abc#x ', 'playlist', SET],
        [`${SET}/s-SeCrEt`, 'playlist', `${SET}/s-SeCrEt`],
        ['https://soundcloud.com/me/', 'profile', PROFILE],
        ['soundcloud.com/me/sets', 'profile', PROFILE]
    ])('%s -> %s', async (input, kind, url) => {
        await expect(soundcloud.normalizeUrl(input)).resolves.toEqual({ kind, url });
    });

    test('short links are followed, only towards SoundCloud', async () => {
        global.fetch = jest.fn(async () => jsonResponse({}, 302, { location: `${SET}?utm=1` }));
        await expect(soundcloud.normalizeUrl('https://on.soundcloud.com/AbC12')).resolves.toMatchObject({ url: SET });
        global.fetch = jest.fn(async () => jsonResponse({}, 302, { location: 'https://evil.example/dj' }));
        await expect(soundcloud.normalizeUrl('https://on.soundcloud.com/AbC12'))
            .rejects.toMatchObject({ code: 'invalid_url' });
    });

    test.each([
        null, '', 'https://soundcloud.com', 'https://evil.example/me', 'https://soundcloud.com.evil.example/me',
        'https://soundcloud.com@evil.example/me', 'file:///etc/passwd', 'https://soundcloud.com/dj/a-track',
        'https://soundcloud.com/discover/sets/charts'
    ])('%s -> 400 invalid_url', async (url) => {
        const res = await add(url).expect(400);
        expect(res.body.code).toBe('invalid_url');
        expect(global.fetch).not.toHaveBeenCalled();
    });
});

describe('profile', () => {
    test('needs the internal secret', async () => {
        await request(app).get('/api/playlists/soundcloud').expect(401);
        await request(app).post('/api/playlists/soundcloud').send({ url: PROFILE }).expect(401);
    });

    test('lists the likes and the playlists, reading all like pages', async () => {
        await add(PROFILE).expect(201);
        await settle();
        const res = await list().expect(200);
        expect(res.body).toMatchObject({ profile: { url: PROFILE, name: 'Me' }, loading: false, error: null });
        expect(ids(res)).toEqual(['likes', '222', '111']);
        expect(res.body.playlists[0]).toMatchObject({ trackCount: 2, lastAddedAt: '2026-01-09T00:00:00Z' });
        expect(res.body.playlists[2]).toMatchObject({ storedTrackCount: 2, accessible: true, removable: false });

        const likes = await tracksOf('likes').expect(200);
        expect(likes.body.tracks.map((t) => [t.id, t.isrc])).toEqual([['9', 'ISRC9'], ['8', 'ISRC8']]);
    });

    test('only the link is written to the database', async () => {
        await add(PROFILE).expect(201);
        await settle();
        expect(db.prepare('SELECT kind, url FROM soundcloud_sources').all()).toEqual([{ kind: 'profile', url: PROFILE }]);
        expect(count('playlists')).toBe(0);
        expect(count('tracks')).toBe(0);
        expect(count('playlist_tracks')).toBe(0);
    });

    test('after a restart everything is read again from the link', async () => {
        await add(PROFILE);
        library.reset();
        web.likes = [5];
        library.preload();
        await settle();
        expect((await tracksOf('likes')).body.tracks.map((t) => t.id)).toEqual(['5']);
    });

    test('refresh sees new content; a failed refresh keeps the old one', async () => {
        await add(PROFILE);
        await settle();
        web.likes = [9, 8, 7];
        expect((await list('?refresh=true').expect(200)).body.playlists[0].trackCount).toBe(3);

        web.down = true;
        await list('?refresh=true').expect(502);
        expect((await list().expect(200)).body.playlists[0].trackCount).toBe(3);
    });

    test('the likes can be refreshed alone', async () => {
        await add(PROFILE);
        web.likes = [4];
        expect((await tracksOf('likes', '?refresh=true').expect(200)).body.tracks.map((t) => t.id)).toEqual(['4']);
    });

    test('an unreadable profile at startup is reported, then retried', async () => {
        await add(PROFILE);
        library.reset();
        web.down = true;
        const res = await list().expect(200);
        expect(res.body.error).toEqual(expect.any(String));
        expect(res.body.playlists).toEqual([]);
        web.down = false;
        expect(ids(await list())).toContain('likes');
    });

    test('an unknown profile is not stored', async () => {
        await add('https://soundcloud.com/nobody').expect(404);
        expect(count('soundcloud_sources')).toBe(0);
    });

    test('removing the profile forgets its content; another user never sees it', async () => {
        await add(PROFILE);
        expect(ids(await list('', other))).toEqual([]);
        await tracksOf('likes', '', other).expect(404);
        await request(app).delete('/api/playlists/soundcloud/profile').set(asUser(me)).expect(200);
        expect((await list()).body).toMatchObject({ profile: null, playlists: [] });
    });
});

describe('playlist links', () => {
    test('adds one playlist, with only its link stored', async () => {
        const res = await add(SET).expect(201);
        expect(res.body.playlist).toMatchObject({ id: '111', name: 'Set 111', storedTrackCount: 2, removable: true });
        expect(db.prepare('SELECT kind, url, external_id FROM soundcloud_sources').all())
            .toEqual([{ kind: 'playlist', url: SET, external_id: '111' }]);
        expect(count('tracks')).toBe(0);
        const detail = await tracksOf('111').expect(200);
        expect(detail.body.tracks.map((t) => [t.position, t.title])).toEqual([[0, 'Song 1'], [2, 'Song 3']]);
    });

    test('adding twice, or with a secret link, keeps one entry', async () => {
        await add(SET);
        await add(`${SET}/s-abc`).expect(201);
        expect(count('soundcloud_sources')).toBe(1);
        expect(ids(await list())).toEqual(['111']);
    });

    test('falls back to the official embed data, without tracks', async () => {
        read.mockRejectedValue(new Error('broken'));
        const res = await add(SET).expect(201);
        expect(res.body.playlist).toMatchObject({ id: '111', name: 'Embed title', accessible: false });
    });

    test('a degraded refresh keeps the tracks in memory', async () => {
        await add(SET);
        read.mockRejectedValue(new Error('broken'));
        await tracksOf('111', '?refresh=true').expect(502);
        expect((await tracksOf('111')).body.tracks).toHaveLength(2);
    });

    test('a link that cannot be read after a restart can still be removed', async () => {
        await add(SET);
        library.reset();
        read.mockRejectedValue(new Error('gone'));
        web.oembedStatus = 404;
        expect((await list()).body.playlists).toEqual([
            expect.objectContaining({ id: '111', name: 'mix', accessible: false, removable: true })
        ]);
        await remove('111').expect(200);
        expect(count('soundcloud_sources')).toBe(0);
    });

    test('a playlist coming from the profile cannot be removed', async () => {
        await add(PROFILE);
        await remove('222').expect(404);
    });

    test('removing the link of a profile playlist keeps it listed', async () => {
        await add(PROFILE);
        await settle();
        await add(SET);
        await remove('111').expect(200);
        const entry = (await list()).body.playlists.find((p) => p.id === '111');
        expect(entry).toMatchObject({ removable: false, storedTrackCount: 2 });
    });
});

describe('search', () => {
    test('finds what is in memory, with the playlists of each track', async () => {
        await add(PROFILE);
        await settle();
        const res = await search('q=song').expect(200);
        expect(res.body.totalTracks).toBe(3);
        expect(res.body.tracks[0]).toMatchObject({ title: 'Song 1', platform: 'soundcloud', playlists: [{ id: '111', name: 'Set 111' }] });
        expect((await search('q=liked&platform=soundcloud')).body.totalTracks).toBe(2);
        expect((await search('q=liked&platform=spotify')).body.totalTracks).toBe(0);
        expect((await search('q=likes')).body.playlists.map((p) => p.id)).toEqual(['likes']);
        await search('q=song&platform=nope').expect(400);
    });

    test('never reads SoundCloud by itself', async () => {
        await add(PROFILE);
        library.reset();
        global.fetch.mockClear();
        expect((await search('q=song')).body.totalTracks).toBe(0);
        expect(global.fetch).not.toHaveBeenCalled();
    });
});
