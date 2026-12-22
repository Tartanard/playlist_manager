require('../helpers/env');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const spotifyService = require('../../src/services/spotifyService');
const downloads = require('../../src/services/downloadService');
const localFiles = require('../../src/services/localFiles');
const youtubeRuns = require('../../src/services/youtubeRunService');
const setRefresh = require('../../src/services/setRefreshService');
const ytdlp = require('../../src/services/ytdlp');
const { createFakeSpotify, playlist, trackItem } = require('../helpers/fakeSpotify');

/** Sprint 16: after a refresh, the followed sets download from YouTube the tracks they do not have */

const FAKE = path.join(__dirname, '../helpers/fake-ytdlp.js');
const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const sp = (id) => ({ platform: 'spotify', id });

let me;
let fake;
let root;
let version = 0;

const refreshSpotify = () => request(app).get('/api/playlists/spotify?refresh=true').set(asUser(me)).expect(200);
const detail = async (id) => (await request(app).get(`/api/meta-playlists/${id}`).set(asUser(me)).expect(200)).body;
const runOf = async (id) =>
    (await request(app).get(`/api/meta-playlists/${id}/youtube`).set(asUser(me)).expect(200)).body.run;
const downloaded = async (id) => (await detail(id)).tracks.filter((t) => t.download?.available).map((t) => t.id);

function spotifyHas(content) {
    version += 1;
    fake.state.playlists = Object.keys(content).map((id) => playlist(id, { snapshot: `snap-${version}` }));
    fake.state.items = Object.fromEntries(Object.entries(content).map(([id, ids]) => [id, ids.map((t) => trackItem(t))]));
}

async function makeSet({ followIt = true } = {}) {
    const { id } = (await request(app).post('/api/meta-playlists').set(asUser(me))
        .send({ name: followIt ? 'Followed' : 'Manual', sources: [sp('p1')] }).expect(201)).body.playlist;
    if (!followIt) await request(app).patch(`/api/meta-playlists/${id}`).set(asUser(me)).send({ followSources: false }).expect(200);
    return id;
}

beforeAll(() => {
    initDatabase();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'playlist-finder-refresh-'));
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(async () => {
    setRefresh.reset();
    youtubeRuns.reset();
    await downloads.reset();
    db.exec(`DELETE FROM playlist_tracks; DELETE FROM tracks; DELETE FROM playlists; DELETE FROM platform_syncs;
             DELETE FROM oauth_tokens; DELETE FROM users; DELETE FROM local_files; DELETE FROM track_files; DELETE FROM track_not_found;`);
    me = userModel.createUser('me@example.com', 'me');
    userModel.saveTokens(me, 'spotify', { accessToken: 'AT', refreshToken: 'RT', expiresIn: 3600 });
    fake = createFakeSpotify();
    global.fetch = fake.fetch;
    spotifyService.sleep = jest.fn(async () => {});
    process.env.DOWNLOAD_DIR = fs.mkdtempSync(path.join(root, 'downloads-'));
    process.env.YTDLP_PATH = FAKE;
    localFiles.reset();
    spotifyHas({ p1: ['a'] });
    await refreshSpotify();
    await setRefresh.idle(); // no set yet: nothing to download
});

afterAll(async () => {
    setRefresh.reset();
    youtubeRuns.reset();
    await downloads.reset();
    delete process.env.DOWNLOAD_DIR;
    delete process.env.YTDLP_PATH;
    delete global.fetch;
    fs.rmSync(root, { recursive: true, force: true });
    jest.restoreAllMocks();
});

test('a refresh downloads the tracks of the followed sets that have no file, and only those', async () => {
    const followed = await makeSet();
    const manual = await makeSet({ followIt: false });

    spotifyHas({ p1: ['a', 'b'] });
    expect((await refreshSpotify()).body.stats).toMatchObject({ downloads: 'queued' });
    await setRefresh.idle();

    expect(await downloaded(followed)).toEqual(['a', 'b']);
    expect(await runOf(manual)).toBeNull(); // not followed: stays at the click

    // nothing new: no new run
    const { startedAt } = await runOf(followed);
    await refreshSpotify();
    await setRefresh.idle();
    expect((await runOf(followed)).startedAt).toBe(startedAt);

    // a new track: only it is downloaded
    spotifyHas({ p1: ['a', 'b', 'c'] });
    await refreshSpotify();
    await setRefresh.idle();
    const run = await runOf(followed);
    expect(run.counts).toMatchObject({ total: 3, already: 2, done: 1 });
    expect(await downloaded(followed)).toEqual(['a', 'b', 'c']);
});

test('a track with no matching video is not searched again at each refresh', async () => {
    const id = await makeSet();
    fake.state.items.p1 = [trackItem('a'), trackItem('n', { name: 'Song nothing' })];
    fake.state.playlists = [playlist('p1', { snapshot: 'snap-nothing' })];
    await refreshSpotify();
    await setRefresh.idle();
    const first = await runOf(id);
    expect(first.counts).toMatchObject({ done: 1, skipped: 1 });

    fake.state.playlists = [playlist('p1', { snapshot: 'snap-nothing-2' })];
    await refreshSpotify();
    await setRefresh.idle();
    expect((await runOf(id)).startedAt).toBe(first.startedAt);
});

test('a new track is downloaded without searching again those not found, even after a restart', async () => {
    const id = await makeSet();
    const has = (snapshot, ...items) => {
        fake.state.items.p1 = items;
        fake.state.playlists = [playlist('p1', { snapshot })];
    };
    const [a, n, far] = [trackItem('a'), trackItem('n', { name: 'Song nothing' }), trackItem('m', { name: 'Song nomatch' })];
    has('nf-1', a, n, far);
    await refreshSpotify();
    await setRefresh.idle();
    const first = await runOf(id);
    expect(first.counts).toMatchObject({ done: 1, skipped: 2 });

    youtubeRuns.reset(); // a restart: the runs are forgotten
    const search = jest.spyOn(ytdlp, 'search');
    try {
        has('nf-2', a, n, far);
        await refreshSpotify();
        await setRefresh.idle();
        expect(await runOf(id)).toBeNull(); // nothing new: no run

        has('nf-3', a, n, far, trackItem('b'));
        await refreshSpotify();
        await setRefresh.idle();
        const run = await runOf(id);
        expect(run.counts).toMatchObject({ already: 1, skipped: 2, done: 1 });
        expect(search).toHaveBeenCalledTimes(1); // only 'b'
        // still listed, with why and the nearest result
        const shown = ({ items }) => items.filter((i) => i.status === 'skipped').map(({ id: t, reason, closest }) => ({ t, reason, closest }));
        expect(shown(run)).toEqual(shown(first));
        expect(shown(run)[1].closest).toMatchObject({ url: expect.any(String) });

        // by hand: they are searched again
        search.mockClear();
        await request(app).post(`/api/meta-playlists/${id}/youtube`).set(asUser(me)).send({}).expect(202);
        await youtubeRuns.whenDone(me, id);
        expect(search).toHaveBeenCalledTimes(2);
    } finally {
        search.mockRestore();
    }
});

test('no download folder: the refresh says so and starts nothing', async () => {
    const id = await makeSet();
    delete process.env.DOWNLOAD_DIR;
    spotifyHas({ p1: ['a', 'b'] });
    expect((await refreshSpotify()).body.stats.downloads).toBe('off');
    await setRefresh.idle();
    expect(await runOf(id)).toBeNull();
});

describe('Refresh on the page of a set', () => {
    const refreshSet = (id, userId = me) => request(app).post(`/api/meta-playlists/${id}/refresh`).set(asUser(userId));

    test('reads its sources again, takes their new tracks and downloads the missing ones', async () => {
        const id = await makeSet();
        await setRefresh.idle();
        spotifyHas({ p1: ['a', 'b'] }); // not synced yet: only this refresh reads it

        const res = await refreshSet(id).expect(200);
        expect(res.body).toMatchObject({ added: 1, marked: 0, failed: [], download: 'queued' });
        await setRefresh.idle();
        expect(await downloaded(id)).toEqual(['a', 'b']);
    });

    test('a set that does not follow its sources keeps its tracks, and downloads the missing ones', async () => {
        const id = await makeSet({ followIt: false });
        spotifyHas({ p1: ['a', 'b'] });

        const res = await refreshSet(id).expect(200);
        expect(res.body).toMatchObject({ added: 0, download: 'queued' });
        await setRefresh.idle();
        expect(await downloaded(id)).toEqual(['a']);
    });

    test('the YouTube run says when the set is waiting in the queue', async () => {
        const id = await makeSet({ followIt: false });
        await refreshSet(id).expect(200);
        const { body } = await request(app).get(`/api/meta-playlists/${id}/youtube`).set(asUser(me)).expect(200);
        expect(body.queued).toBe(true); // its run is searching or downloading 'a'
        await setRefresh.idle();
        expect((await request(app).get(`/api/meta-playlists/${id}/youtube`).set(asUser(me))).body.queued).toBe(false);
    });

    test('a source that cannot be read is reported', async () => {
        const id = await makeSet();
        db.prepare('DELETE FROM oauth_tokens').run();
        const res = await refreshSet(id).expect(200);
        expect(res.body.failed).toEqual([{ platform: 'spotify', id: 'p1', error: 'Spotify is not connected' }]);
    });

    test("another user's set: 404", async () => {
        const id = await makeSet();
        const other = userModel.createUser('other@example.com', 'other');
        await refreshSet(id, other).expect(404);
    });
});
