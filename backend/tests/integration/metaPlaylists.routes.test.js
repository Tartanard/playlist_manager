require('../helpers/env');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const playlistModel = require('../../src/models/playlistModel');
const soundcloud = require('../../src/services/soundcloudService');
const library = require('../../src/services/soundcloudLibrary');
const spotifyService = require('../../src/services/spotifyService');
const { createFakeSpotify, trackItem } = require('../helpers/fakeSpotify');

const SET = 'https://soundcloud.com/dj/sets/mix';
const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const sp = (id) => ({ platform: 'spotify', id });
const sc = (id) => ({ platform: 'soundcloud', id });

let me;
let other;

const create = (body, userId = me) => request(app).post('/api/meta-playlists').set(asUser(userId)).send(body);
const add = (id, tracks, userId = me) =>
    request(app).post(`/api/meta-playlists/${id}/tracks`).set(asUser(userId)).send({ tracks });
const detail = (id, userId = me) => request(app).get(`/api/meta-playlists/${id}`).set(asUser(userId));
const list = (userId = me) => request(app).get('/api/meta-playlists').set(asUser(userId));
const refs = (res) => res.body.tracks.map((t) => `${t.platform}:${t.id}`);

/** A cached Spotify playlist of a user */
function spotifyPlaylist(userId, trackIds) {
    playlistModel.syncPlaylists(userId, 'spotify', [{ externalId: 'p1', name: 'Mine' }]);
    const row = playlistModel.findRow(userId, 'spotify', 'p1');
    playlistModel.replacePlaylistTracks(row.id, 'spotify', {
        accessible: true,
        tracks: trackIds.map((id, position) => ({ externalId: id, title: `Title ${id}`, artist: 'A', position }))
    });
}

/** A SoundCloud playlist added by its link, held in memory */
const addSoundcloud = () =>
    request(app).post('/api/playlists/soundcloud').set(asUser(me)).send({ url: SET }).expect(201);

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec('DELETE FROM soundcloud_sources; DELETE FROM users; DELETE FROM tracks;');
    me = userModel.createUser('me@example.com', 'me');
    other = userModel.createUser('other@example.com', 'other');
    spotifyPlaylist(me, ['a', 'b', 'c']);
    library.reset();
    soundcloud.client = null;
    soundcloud.createClient = () => ({
        getPlaylist: async () => ({
            id: 111, title: 'Mix', trackCount: 1, curator: { username: 'DJ' },
            tracks: [{ id: 7, title: 'Cloud song', artist: { username: 'DJ' } }]
        })
    });
});

afterAll(() => jest.restoreAllMocks());

test('needs the internal secret and a user id', async () => {
    await request(app).get('/api/meta-playlists').expect(401);
    await request(app).post('/api/meta-playlists').send({ name: 'x' }).expect(401);
});

test('creates an empty meta-playlist, then lists it', async () => {
    const res = await create({ name: '  Best of  ', description: ' ' }).expect(201);
    expect(res.body.playlist).toMatchObject({ platform: 'meta', name: 'Best of', description: null, trackCount: 0 });

    expect((await list().expect(200)).body.playlists).toEqual([res.body.playlist]);
    expect((await list(other).expect(200)).body.playlists).toEqual([]);
});

test.each([
    [{}],
    [{ name: '   ' }],
    [{ name: 'x'.repeat(101) }],
    [{ name: 'x', description: 5 }],
    [{ name: 'x', tracks: 'a' }],
    [{ name: 'x', tracks: [null] }],
    [{ name: 'x', tracks: [{ platform: 'youtube', id: 'a' }] }],
    [{ name: 'x', tracks: [{ platform: 'spotify', id: 5 }] }],
    [{ name: 'x', tracks: Array(501).fill(sp('a')) }]
])('refuses the body %j', async (body) => {
    const res = await create(body).expect(400);
    expect(res.body.code).toBe('invalid_body');
    expect((await list()).body.playlists).toEqual([]);
});

test('mixes platforms and keeps the order tracks were added in', async () => {
    await addSoundcloud();
    const { id } = (await create({ name: 'Mix', tracks: [sp('b'), sc('7')] }).expect(201)).body.playlist;
    await add(id, [sp('a'), sp('c')]).expect(200);

    const res = await detail(id).expect(200);
    expect(refs(res)).toEqual(['spotify:b', 'soundcloud:7', 'spotify:a', 'spotify:c']);
    expect(res.body.tracks.map((t) => t.position)).toEqual([0, 1, 2, 3]);
    expect(res.body.tracks[1]).toMatchObject({ title: 'Cloud song', artist: 'DJ', available: true });
    expect(res.body.playlist.trackCount).toBe(4);
});

test('a duplicate is ignored and counted', async () => {
    const { id } = (await create({ name: 'Mix', tracks: [sp('a'), sp('a')] }).expect(201)).body.playlist;
    const res = await add(id, [sp('a'), sp('b'), sp('b')]).expect(200);

    expect(res.body).toMatchObject({ added: 1, duplicates: 2, playlist: { trackCount: 2 } });
    expect((await detail(id)).body.tracks.map((t) => t.position)).toEqual([0, 1]);
});

test('an unknown track refuses the whole request', async () => {
    const res = await create({ name: 'Mix', tracks: [sp('a'), sp('nope')] }).expect(404);
    expect(res.body.code).toBe('track_not_found');
    expect((await list()).body.playlists).toEqual([]);

    const { id } = (await create({ name: 'Mix' })).body.playlist;
    await add(id, [sp('a'), sc('7')]).expect(404); // no SoundCloud link yet
    expect((await detail(id)).body.tracks).toEqual([]);
    await add(id, []).expect(400);
});

test('another user can neither see the playlist nor use my tracks', async () => {
    const { id } = (await create({ name: 'Mine', tracks: [sp('a')] })).body.playlist;

    await detail(id, other).expect(404);
    await add(id, [sp('a')], other).expect(404);
    await create({ name: 'Theirs', tracks: [sp('a')] }, other).expect(404);
    await detail('abc').expect(404);
});

test('a Spotify playlist is not a meta-playlist', async () => {
    const row = playlistModel.findRow(me, 'spotify', 'p1');
    await detail(row.id).expect(404);
    await add(row.id, [sp('a')]).expect(404);
});

test('stores no SoundCloud content, and keeps the reference when the content is gone', async () => {
    await addSoundcloud();
    const { id } = (await create({ name: 'Mix', tracks: [sc('7')] }).expect(201)).body.playlist;

    expect(db.prepare("SELECT COUNT(*) AS n FROM tracks WHERE platform = 'soundcloud'").get().n).toBe(0);
    expect(JSON.stringify(db.prepare('SELECT * FROM meta_playlist_tracks').all())).not.toContain('Cloud song');

    await request(app).delete('/api/playlists/soundcloud/111').set(asUser(me)).expect(200);
    const res = await detail(id).expect(200);
    expect(res.body.tracks).toEqual([expect.objectContaining({ id: '7', available: false, title: null })]);
});

test('says to retry while SoundCloud tracks are still being read', async () => {
    jest.spyOn(library, 'lookup').mockResolvedValueOnce({ tracks: new Map(), loading: true });
    const res = await create({ name: 'Mix', tracks: [sc('7')] }).expect(409);
    expect(res.body.code).toBe('soundcloud_loading');
});

test('a Spotify sync keeps the tracks a meta-playlist uses', async () => {
    const { id } = (await create({ name: 'Mix', tracks: [sp('a')] })).body.playlist;

    playlistModel.syncPlaylists(me, 'spotify', []); // the source playlist disappeared
    expect(playlistModel.deleteOrphanTracks('spotify')).toBe(2); // b and c only

    expect((await detail(id)).body.tracks[0]).toMatchObject({ title: 'Title a', available: true });
    await create({ name: 'Again', tracks: [sp('a')] }).expect(201);
});

describe('management', () => {
    const edit = (id, body, userId = me) =>
        request(app).put(`/api/meta-playlists/${id}`).set(asUser(userId)).send(body);
    const destroy = (id, userId = me) => request(app).delete(`/api/meta-playlists/${id}`).set(asUser(userId));
    const removeTrack = (id, ref, userId = me) =>
        request(app).delete(`/api/meta-playlists/${id}/tracks/${ref.platform}/${ref.id}`).set(asUser(userId));
    const move = (id, ref, position, userId = me) =>
        request(app).put(`/api/meta-playlists/${id}/reorder`).set(asUser(userId)).send({ ...ref, position });
    const stored = () => db.prepare('SELECT COUNT(*) AS n FROM meta_playlist_tracks').get().n;
    const positions = (res) => res.body.tracks.map((t) => t.position);

    let id;
    beforeEach(async () => {
        id = (await create({ name: 'Mix', description: 'Old', tracks: [sp('a'), sp('b'), sp('c')] })).body.playlist.id;
    });

    test('renames and replaces the description', async () => {
        const res = await edit(id, { name: ' New ' }).expect(200);
        expect(res.body.playlist).toMatchObject({ name: 'New', description: null, trackCount: 3 });
        await edit(id, { name: '' }).expect(400);
        expect((await detail(id)).body.playlist.name).toBe('New');
    });

    test('removes a track and closes the gap', async () => {
        const res = await removeTrack(id, sp('b')).expect(200);
        expect(res.body.playlist.trackCount).toBe(2);

        const after = await detail(id);
        expect(refs(after)).toEqual(['spotify:a', 'spotify:c']);
        expect(positions(after)).toEqual([0, 1]);

        expect((await removeTrack(id, sp('b')).expect(404)).body.code).toBe('not_in_playlist');
        await removeTrack(id, sc('a')).expect(404); // same id, other platform
    });

    test('removes a SoundCloud track whose content is gone', async () => {
        await addSoundcloud();
        await add(id, [sc('7')]).expect(200);
        library.reset();
        db.exec('DELETE FROM soundcloud_sources');

        await removeTrack(id, sc('7')).expect(200);
        expect(stored()).toBe(3);
    });

    test('moves a track up and down', async () => {
        await move(id, sp('c'), 0).expect(200);
        expect(refs(await detail(id))).toEqual(['spotify:c', 'spotify:a', 'spotify:b']);

        await move(id, sp('c'), 2).expect(200);
        const res = await detail(id);
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c']);
        expect(positions(res)).toEqual([0, 1, 2]);
    });

    test.each([[-1], [3], [1.5], ['1'], [undefined]])('refuses the position %j', async (position) => {
        await move(id, sp('a'), position).expect(400);
        expect(refs(await detail(id))).toEqual(['spotify:a', 'spotify:b', 'spotify:c']);
    });

    test('moves tracks in a playlist of more than 100', async () => {
        const ids = Array.from({ length: 150 }, (_, i) => `t${i}`);
        spotifyPlaylist(me, ids);
        const big = (await create({ name: 'Big', tracks: ids.map(sp) }).expect(201)).body.playlist.id;

        await move(big, sp('t149'), 0).expect(200);
        await move(big, sp('t10'), 120).expect(200);

        const expected = ['t149', ...ids.slice(0, 149)];
        expected.splice(120, 0, ...expected.splice(expected.indexOf('t10'), 1));
        const res = await detail(big);
        expect(res.body.tracks.map((t) => t.id)).toEqual(expected);
        expect(positions(res)).toEqual(ids.map((_, i) => i));
    });

    test('a failed write leaves the order untouched', async () => {
        db.exec(`CREATE TRIGGER fail_update BEFORE UPDATE ON meta_playlist_tracks
                 BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
        try {
            await removeTrack(id, sp('a')).expect(500);
            await move(id, sp('c'), 0).expect(500);
        } finally {
            db.exec('DROP TRIGGER fail_update');
        }
        const res = await detail(id);
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c']);
        expect(positions(res)).toEqual([0, 1, 2]);
    });

    test('deletes the meta-playlist and its references only', async () => {
        await destroy(id).expect(200);
        expect((await list()).body.playlists).toEqual([]);
        expect(stored()).toBe(0);
        expect(playlistModel.findRow(me, 'spotify', 'p1').stored_track_count).toBe(3);
        await destroy(id).expect(404);
    });

    test('never touches a native playlist', async () => {
        const row = playlistModel.findRow(me, 'spotify', 'p1');
        await destroy(row.id).expect(404);
        await edit(row.id, { name: 'Hacked' }).expect(404);
        expect(playlistModel.findRow(me, 'spotify', 'p1').name).toBe('Mine');
    });

    test('another user cannot change it', async () => {
        await edit(id, { name: 'Hacked' }, other).expect(404);
        await removeTrack(id, sp('a'), other).expect(404);
        await move(id, sp('c'), 0, other).expect(404);
        await destroy(id, other).expect(404);

        const res = await detail(id);
        expect(res.body.playlist.name).toBe('Mix');
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c']);
    });
});

describe('from playlists', () => {
    const addSources = (id, sources, userId = me) =>
        request(app).post(`/api/meta-playlists/${id}/sources`).set(asUser(userId)).send({ sources });
    const metaCount = () => db.prepare('SELECT COUNT(*) AS n FROM playlists WHERE is_meta = 1').get().n;

    /** Cached Spotify playlists. { p1: ['a'] } is read, null was never read, false is not readable */
    function spotifyPlaylists(contents, userId = me) {
        playlistModel.syncPlaylists(userId, 'spotify',
            Object.keys(contents).map((externalId) => ({ externalId, name: `Name ${externalId}` })));
        for (const [externalId, ids] of Object.entries(contents)) {
            if (ids === null) continue;
            const row = playlistModel.findRow(userId, 'spotify', externalId);
            playlistModel.replacePlaylistTracks(row.id, 'spotify', {
                accessible: Boolean(ids),
                tracks: (ids || []).map((id, position) => ({ externalId: id, title: `Title ${id}`, artist: 'A', position }))
            });
        }
    }

    const originalFetch = global.fetch;
    afterEach(() => {
        global.fetch = originalFetch;
    });

    function fakeSpotify(items) {
        const fake = createFakeSpotify();
        fake.state.items = items;
        global.fetch = fake.fetch;
        userModel.saveTokens(me, spotifyService.PLATFORM, {
            accessToken: 'ACCESS', refreshToken: 'REFRESH', expiresIn: 3600
        });
        return fake;
    }

    test('takes the base first, then the others, then the tracks; a duplicate keeps its first place', async () => {
        spotifyPlaylists({ p1: ['a', 'b'], p2: ['c', 'a', 'd'], p3: ['e', 'b'] });
        const { id } = (await create({
            name: 'Mix', sources: [sp('p2'), sp('p1'), sp('p3')], tracks: [sp('e'), sp('a')]
        }).expect(201)).body.playlist;

        const res = await detail(id);
        expect(refs(res)).toEqual(['spotify:c', 'spotify:a', 'spotify:d', 'spotify:b', 'spotify:e']);
        expect(res.body.tracks.map((t) => t.position)).toEqual([0, 1, 2, 3, 4]);
    });

    test('adds playlists to an existing one and counts what was skipped', async () => {
        spotifyPlaylists({ p1: ['a', 'b'], p2: ['b', 'c'] });
        const { id } = (await create({ name: 'Mix', sources: [sp('p1')] })).body.playlist;

        const res = await addSources(id, [sp('p2')]).expect(200);
        expect(res.body).toMatchObject({ added: 1, duplicates: 1, playlist: { trackCount: 3 } });
        expect(refs(await detail(id))).toEqual(['spotify:a', 'spotify:b', 'spotify:c']);
        await addSources(id, []).expect(400);
    });

    test('is a copy: the meta-playlist does not follow its source', async () => {
        spotifyPlaylists({ p1: ['a'] });
        const { id } = (await create({ name: 'Mix', sources: [sp('p1')] })).body.playlist;

        spotifyPlaylists({ p1: ['a', 'b'] });
        expect(refs(await detail(id))).toEqual(['spotify:a']);
    });

    test('mixes platforms and stores no SoundCloud content', async () => {
        await addSoundcloud();
        spotifyPlaylists({ p1: ['a'] });
        const { id } = (await create({ name: 'Mix', sources: [sc('111'), sp('p1')] }).expect(201)).body.playlist;

        expect(refs(await detail(id))).toEqual(['soundcloud:7', 'spotify:a']);
        expect(db.prepare("SELECT COUNT(*) AS n FROM tracks WHERE platform = 'soundcloud'").get().n).toBe(0);
    });

    test('is not limited to 500 tracks', async () => {
        spotifyPlaylists({ p1: Array.from({ length: 700 }, (_, i) => `t${i}`) });
        const res = await create({ name: 'Big', sources: [sp('p1')] }).expect(201);
        expect(res.body.playlist.trackCount).toBe(700);
    });

    test('reads a Spotify playlist never read before', async () => {
        spotifyPlaylists({ fresh: null });
        const fake = fakeSpotify({ fresh: [trackItem('x'), trackItem('y')] });

        const { id } = (await create({ name: 'Mix', sources: [sp('fresh')] }).expect(201)).body.playlist;
        expect(refs(await detail(id))).toEqual(['spotify:x', 'spotify:y']);
        expect(fake.itemCalls('fresh')).toBe(1);
    });

    test.each([
        ['a followed Spotify playlist', sp('closed'), 409, 'source_not_accessible'],
        ['a Spotify playlist answering 403', sp('unread'), 409, 'source_not_accessible'],
        ['an unknown Spotify playlist', sp('nope'), 404, 'source_not_found'],
        ['an unknown SoundCloud playlist', sc('999'), 404, 'playlist_not_found']
    ])('saves nothing with %s', async (_, bad, status, code) => {
        spotifyPlaylists({ p1: ['a'], p2: ['b'], closed: false, unread: null });
        fakeSpotify({ unread: 403 });
        const { id } = (await create({ name: 'Mix', sources: [sp('p1')] })).body.playlist;

        expect((await create({ name: 'Other', sources: [sp('p2'), bad] }).expect(status)).body.code).toBe(code);
        await addSources(id, [sp('p2'), bad]).expect(status);

        expect(metaCount()).toBe(1);
        expect(refs(await detail(id))).toEqual(['spotify:a']);
    });

    test('saves nothing with a SoundCloud playlist that gives no track list', async () => {
        jest.spyOn(library, 'tracks').mockResolvedValueOnce({
            playlist: { name: 'Hidden', accessible: false }, tracks: []
        });
        const res = await create({ name: 'Mix', sources: [sc('111')] }).expect(409);
        expect(res.body.error).toContain('Hidden');
        expect(metaCount()).toBe(0);
    });

    test('never reads the playlists of another user', async () => {
        await addSoundcloud();
        spotifyPlaylists({ p1: ['a'] });
        await create({ name: 'Theirs', sources: [sp('p1')] }, other).expect(404);
        await create({ name: 'Theirs', sources: [sc('111')] }, other).expect(404);

        const { id } = (await create({ name: 'Mine' })).body.playlist;
        await addSources(id, [sp('p1')], other).expect(404);
        expect(metaCount()).toBe(1);
    });

    test.each([['x'], [[null]], [[{ platform: 'meta', id: '1' }]], [Array(21).fill(sp('p1'))]])(
        'refuses the sources %j', async (sources) => {
            expect((await create({ name: 'Mix', sources }).expect(400)).body.code).toBe('invalid_body');
        });
});
