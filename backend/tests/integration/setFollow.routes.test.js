require('../helpers/env');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const soundcloud = require('../../src/services/soundcloudService');
const library = require('../../src/services/soundcloudLibrary');
const spotifyService = require('../../src/services/spotifyService');
const follow = require('../../src/services/setFollowService');
const { createFakeSpotify, playlist, trackItem } = require('../helpers/fakeSpotify');

/** Sprint 16: sets that follow their source playlists */

const SET_URL = 'https://soundcloud.com/dj/sets/mix';
const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const sp = (id) => ({ platform: 'spotify', id });
const sc = (id) => ({ platform: 'soundcloud', id });

let me;
let other;
let fake;
let cloudTracks; // ids of the tracks of the SoundCloud playlist

const create = (body, userId = me) => request(app).post('/api/meta-playlists').set(asUser(userId)).send(body);
const detail = (id, userId = me) => request(app).get(`/api/meta-playlists/${id}`).set(asUser(userId));
const setFollow = (id, followSources, userId = me) =>
    request(app).patch(`/api/meta-playlists/${id}`).set(asUser(userId)).send({ followSources });
const addSources = (id, sources) =>
    request(app).post(`/api/meta-playlists/${id}/sources`).set(asUser(me)).send({ sources });
const removeSource = (id, platform, sourceId, userId = me) =>
    request(app).delete(`/api/meta-playlists/${id}/sources/${platform}/${sourceId}`).set(asUser(userId));
const removeTrack = (id, platform, trackId) =>
    request(app).delete(`/api/meta-playlists/${id}/tracks/${platform}/${trackId}`).set(asUser(me));
const refreshSpotify = () => request(app).get('/api/playlists/spotify?refresh=true').set(asUser(me)).expect(200);

/** "Refresh" on SoundCloud, then wait for the tracks read in the background and the update that follows */
async function refreshSoundcloud() {
    await request(app).get('/api/playlists/soundcloud?refresh=true').set(asUser(me)).expect(200);
    await library.whenLoaded(me);
    await new Promise((resolve) => setImmediate(resolve));
}

const refs = (res) => res.body.tracks.map((t) => `${t.platform}:${t.id}`);
const marked = (res) => res.body.tracks.filter((t) => t.sourceRemoved).map((t) => `${t.platform}:${t.id}`);

/** The Spotify playlists of the fake account: id -> track ids (a number: HTTP status) */
function spotifyHas(content) {
    let version = Number(fake.state.playlists[0]?.snapshot_id?.split('-')[1] ?? 0) + 1;
    fake.state.playlists = Object.keys(content).map((id) => playlist(id, { snapshot: `snap-${version}` }));
    version += 1;
    fake.state.items = Object.fromEntries(Object.entries(content).map(([id, tracks]) => [
        id, typeof tracks === 'number' ? tracks : tracks.map((t) => trackItem(t))
    ]));
}

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(async () => {
    db.exec(`DELETE FROM soundcloud_sources; DELETE FROM playlist_tracks; DELETE FROM tracks; DELETE FROM playlists;
             DELETE FROM platform_syncs; DELETE FROM oauth_tokens; DELETE FROM users;`);
    me = userModel.createUser('me@example.com', 'me');
    other = userModel.createUser('other@example.com', 'other');
    userModel.saveTokens(me, 'spotify', { accessToken: 'AT', refreshToken: 'RT', expiresIn: 3600 });
    fake = createFakeSpotify();
    global.fetch = fake.fetch;
    spotifyService.sleep = jest.fn(async () => {});
    spotifyHas({ p1: ['a', 'b', 'c'], p2: ['c', 'd'] });
    await refreshSpotify();

    cloudTracks = [7];
    library.reset();
    soundcloud.client = null;
    soundcloud.createClient = () => ({
        getPlaylist: async () => ({
            id: 111, title: 'Mix', trackCount: cloudTracks.length, curator: { username: 'DJ' },
            tracks: cloudTracks.map((id) => ({ id, title: `Cloud ${id}`, artist: { username: 'DJ' } }))
        })
    });
});

afterAll(() => {
    delete global.fetch;
    jest.restoreAllMocks();
});

/** A set made from p1 and the SoundCloud playlist, following them */
async function followedSet({ sources = [sp('p1'), sc('111')], followIt = true } = {}) {
    if (sources.some((s) => s.platform === 'soundcloud')) {
        await request(app).post('/api/playlists/soundcloud').set(asUser(me)).send({ url: SET_URL }).expect(201);
    }
    const { id } = (await create({ name: 'Set', sources }).expect(201)).body.playlist;
    if (!followIt) await setFollow(id, false).expect(200); // a new set follows its sources
    return id;
}

describe('sources of a set', () => {
    test('are kept at creation and by "Add a playlist", with their names', async () => {
        const id = await followedSet({ followIt: false });
        await addSources(id, [sp('p2')]).expect(200);

        const res = await detail(id).expect(200);
        expect(res.body.playlist).toMatchObject({ followSources: false });
        expect(res.body.sources).toEqual([
            expect.objectContaining({ platform: 'spotify', id: 'p1', name: 'Playlist p1', available: true }),
            expect.objectContaining({ platform: 'soundcloud', id: '111', name: 'Mix', available: true }),
            expect.objectContaining({ platform: 'spotify', id: 'p2', name: 'Playlist p2', available: true })
        ]);
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c', 'soundcloud:7', 'spotify:d']);
    });

    test('adding a source again keeps its place and adds nothing twice', async () => {
        const id = await followedSet({ sources: [sp('p1'), sp('p2')], followIt: false });
        const res = await addSources(id, [sp('p1')]).expect(200);
        expect(res.body).toMatchObject({ added: 0, duplicates: 3 });
        expect((await detail(id)).body.sources.map((s) => s.id)).toEqual(['p1', 'p2']);
    });

    test('a source can be removed: its tracks stay, it is no longer followed', async () => {
        const id = await followedSet({ sources: [sp('p1'), sp('p2')] });
        await removeSource(id, 'spotify', 'p2').expect(200);
        await removeSource(id, 'spotify', 'p2').expect(404, /source_not_in_set/);
        await removeSource(id, 'spotify', 'p1', other).expect(404);

        spotifyHas({ p1: ['a', 'b', 'c'], p2: ['c', 'd', 'e'] });
        await refreshSpotify();
        const res = await detail(id);
        expect(res.body.sources.map((s) => s.id)).toEqual(['p1']);
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c', 'spotify:d']);
    });
});

describe('PATCH followSources', () => {
    test('a new set follows its sources by default', async () => {
        const { playlist } = (await create({ name: 'New', sources: [sp('p1')] }).expect(201)).body;
        expect(playlist.followSources).toBe(true);
        expect(playlist.sourcesSyncedAt).not.toBeNull();
        const manual = (await create({ name: 'By hand' }).expect(201)).body.playlist;
        expect(manual.followSources).toBe(true); // nothing to follow until "Add a playlist"
    });

    test('needs a boolean, and only on a set of the user', async () => {
        const id = await followedSet({ sources: [sp('p1')], followIt: false });
        await setFollow(id, 'yes').expect(400, /followSources/);
        await request(app).patch(`/api/meta-playlists/${id}`).set(asUser(me)).send({}).expect(400);
        await setFollow(id, true, other).expect(404);
        await setFollow('999', true).expect(404);
    });

    test('following brings in at once what the sources got since the set was made', async () => {
        const id = await followedSet({ sources: [sp('p1')], followIt: false });
        spotifyHas({ p1: ['a', 'b', 'c', 'x'], p2: ['c', 'd'] });
        await refreshSpotify();
        expect(refs(await detail(id))).toEqual(['spotify:a', 'spotify:b', 'spotify:c']); // not followed: unchanged

        const res = await setFollow(id, true).expect(200);
        expect(res.body).toMatchObject({ added: 1, marked: 0, playlist: { followSources: true } });
        const after = await detail(id);
        expect(refs(after)).toEqual(['spotify:a', 'spotify:b', 'spotify:c', 'spotify:x']);
        expect(after.body.playlist.sourcesSyncedAt).not.toBeNull();

        expect((await setFollow(id, false).expect(200)).body).toMatchObject({ added: 0, playlist: { followSources: false } });
    });
});

describe('update of a followed set', () => {
    test('new tracks come at the end, in source order, without duplicate; Spotify and SoundCloud mixed', async () => {
        const id = await followedSet({ sources: [sp('p1'), sc('111'), sp('p2')] });
        await removeTrack(id, 'spotify', 'b').expect(200); // moved by hand: the others stay in place

        spotifyHas({ p1: ['y', 'a', 'b', 'c', 'x'], p2: ['c', 'd', 'x', 'z'] });
        const sync = await refreshSpotify();
        expect(sync.body.stats.sets).toMatchObject({ sets: 1, updated: 1, added: 3, marked: 0 });
        expect(refs(await detail(id))).toEqual([
            'spotify:a', 'spotify:c', 'soundcloud:7', 'spotify:d', 'spotify:y', 'spotify:x', 'spotify:z'
        ]);

        cloudTracks = [8, 7];
        await refreshSoundcloud();
        expect(refs(await detail(id)).slice(-1)).toEqual(['soundcloud:8']);
    });

    test('a set that does not follow its sources never changes', async () => {
        const id = await followedSet({ followIt: false });
        spotifyHas({ p1: ['a'], p2: ['c', 'd'] });
        await refreshSpotify();
        cloudTracks = [9];
        await refreshSoundcloud();

        const res = await detail(id);
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c', 'soundcloud:7']);
        expect(marked(res)).toEqual([]);
    });

    test('a track removed from its source is kept and marked, unless another source still has it', async () => {
        const id = await followedSet({ sources: [sp('p1'), sp('p2'), sc('111')] });
        spotifyHas({ p1: ['a'], p2: ['c', 'd'] }); // b and c left p1; c is still in p2
        cloudTracks = [];
        expect((await refreshSpotify()).body.stats.sets).toMatchObject({ marked: 1 });
        await refreshSoundcloud();

        const res = await detail(id);
        expect(refs(res)).toEqual(['spotify:a', 'spotify:b', 'spotify:c', 'spotify:d', 'soundcloud:7']);
        expect(marked(res)).toEqual(['spotify:b', 'soundcloud:7']);

        // back in a source: no longer marked, and not added twice
        spotifyHas({ p1: ['a'], p2: ['c', 'd', 'b'] });
        await refreshSpotify();
        const back = await detail(id);
        expect(marked(back)).toEqual(['soundcloud:7']);
        expect(refs(back)).toHaveLength(5);
    });

    test('a track removed by hand is never put back, even when it is still in a source', async () => {
        const id = await followedSet({ sources: [sp('p1'), sp('p2')] });
        await removeTrack(id, 'spotify', 'c').expect(200);

        spotifyHas({ p1: ['a', 'b', 'c', 'e'], p2: ['d', 'c'] }); // c moved within p2, e is new
        await refreshSpotify();
        expect(refs(await detail(id))).toEqual(['spotify:a', 'spotify:b', 'spotify:d', 'spotify:e']);
    });

    test('an unreadable source is skipped: nothing removed nor marked, the other sources updated', async () => {
        const id = await followedSet({ sources: [sp('p1'), sp('p2'), sc('111')] });
        spotifyHas({ p1: 403, p2: ['c', 'd', 'f'] });
        cloudTracks = [7, 8];
        const sync = await refreshSpotify();
        expect(sync.body.stats.sets.unreadable).toEqual([
            expect.objectContaining({ setId: id, setName: 'Set', platform: 'spotify', id: 'p1', name: 'Playlist p1' })
        ]);
        await refreshSoundcloud();

        const res = await detail(id);
        expect(refs(res)).toEqual([
            'spotify:a', 'spotify:b', 'spotify:c', 'spotify:d', 'soundcloud:7', 'spotify:f', 'soundcloud:8'
        ]);
        expect(marked(res)).toEqual([]);
        expect(res.body.sources.find((s) => s.id === 'p1')).toMatchObject({ available: false });

        // readable again, with b gone and g new: compared with what it held before it failed
        spotifyHas({ p1: ['a', 'c', 'g'], p2: ['c', 'd', 'f'] });
        await refreshSpotify();
        const after = await detail(id);
        expect(refs(after).slice(-1)).toEqual(['spotify:g']);
        expect(marked(after)).toEqual(['spotify:b']);
    });

    test('a SoundCloud playlist not read yet is skipped', async () => {
        const id = await followedSet({ sources: [sp('p1'), sc('111')] });
        library.reset(); // a restart: the memory is empty until SoundCloud is read again
        expect(follow.updateSet(me, Number(id))).toMatchObject({
            added: 0, marked: 0, unreadable: [{ platform: 'soundcloud', id: '111', name: null }]
        });
        expect(marked(await detail(id))).toEqual([]);
    });

    test('a set made before Sprint 16 has no source until "Add a playlist" is done again', async () => {
        const { id } = (await create({ name: 'Old', tracks: [sp('a'), sp('b')] }).expect(201)).body.playlist;
        await setFollow(id, true).expect(200);
        expect((await detail(id)).body.sources).toEqual([]);

        const res = await addSources(id, [sp('p1')]).expect(200);
        expect(res.body).toMatchObject({ added: 1, duplicates: 2 });
        spotifyHas({ p1: ['a', 'b', 'c', 'h'], p2: ['c', 'd'] });
        await refreshSpotify();
        expect(refs(await detail(id))).toEqual(['spotify:a', 'spotify:b', 'spotify:c', 'spotify:h']);
    });

    test('the sets of another user are not touched', async () => {
        const id = await followedSet({ sources: [sp('p1')] });
        expect(follow.updateUser(other)).toMatchObject({ sets: 0 });
        expect(refs(await detail(id))).toEqual(['spotify:a', 'spotify:b', 'spotify:c']);
    });
});
