require('../helpers/env');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const playlistModel = require('../../src/models/playlistModel');
const soundcloud = require('../../src/services/soundcloudService');
const library = require('../../src/services/soundcloudLibrary');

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
