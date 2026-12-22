require('../helpers/env');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const playlistModel = require('../../src/models/playlistModel');
const downloads = require('../../src/services/downloadService');
const localFiles = require('../../src/services/localFiles');
const youtubeRuns = require('../../src/services/youtubeRunService');

const FAKE = path.join(__dirname, '../helpers/fake-ytdlp.js');
const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const sp = (id) => ({ platform: 'spotify', id });

let me;
let other;
let root;
let directory;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, timeoutMs = 8000) {
    const end = Date.now() + timeoutMs;
    for (;;) {
        const value = await check();
        if (value) return value;
        if (Date.now() > end) throw new Error('Timed out');
        await sleep(20);
    }
}

const start = (setId, body = {}, userId = me) =>
    request(app).post(`/api/meta-playlists/${setId}/youtube`).set(asUser(userId)).send(body);
const runOf = async (setId, userId = me) =>
    (await request(app).get(`/api/meta-playlists/${setId}/youtube`).set(asUser(userId)).expect(200)).body.run;
const finished = (setId) => until(async () => {
    const run = await runOf(setId);
    return run && run.status !== 'running' ? run : null;
});
const detail = async (setId) =>
    (await request(app).get(`/api/meta-playlists/${setId}`).set(asUser(me)).expect(200)).body;

/** A cached Spotify playlist of mine: [id, title, seconds|null] */
function library(tracks) {
    playlistModel.syncPlaylists(me, 'spotify', [{ externalId: 'p1', name: 'Mine' }]);
    const row = playlistModel.findRow(me, 'spotify', 'p1');
    playlistModel.replacePlaylistTracks(row.id, 'spotify', {
        accessible: true,
        tracks: tracks.map(([id, title, seconds], position) => ({
            externalId: id, title, artist: 'Band', durationMs: seconds === null ? null : seconds * 1000, position
        }))
    });
}

async function set(ids, extra = []) {
    const res = await request(app).post('/api/meta-playlists').set(asUser(me))
        .send({ name: 'Party', tracks: [...ids.map(sp), ...extra] }).expect(201);
    return res.body.playlist.id;
}

beforeAll(() => {
    initDatabase();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'playlist-finder-youtube-'));
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(async () => {
    youtubeRuns.reset();
    await downloads.reset();
    db.exec('DELETE FROM users; DELETE FROM tracks; DELETE FROM local_files; DELETE FROM track_files; DELETE FROM track_not_found;');
    me = userModel.createUser('me@example.com', 'me');
    other = userModel.createUser('other@example.com', 'other');
    directory = fs.mkdtempSync(path.join(root, 'downloads-'));
    process.env.DOWNLOAD_DIR = directory;
    process.env.YTDLP_PATH = FAKE;
    localFiles.reset();
    library([
        ['a', 'Song one', 200],
        ['b', 'Song nomatch', 200],
        ['c', 'Song nothing', 200],
        ['d', 'Song without length', null],
        ['e', 'Song faildownload', 200],
        ['f', 'Song two', 200],
        ['g', 'Song slowdownload', 200],
        ['h', 'Song failsearch', 200],
        ['i', 'Song slowsearch', 200]
    ]);
});

afterAll(async () => {
    youtubeRuns.reset();
    await downloads.reset();
    delete process.env.DOWNLOAD_DIR;
    delete process.env.YTDLP_PATH;
    fs.rmSync(root, { recursive: true, force: true });
    jest.restoreAllMocks();
});

test('no run before the first one', async () => {
    const id = await set(['a']);
    expect(await runOf(id)).toBeNull();
});

test('finds each track on YouTube, downloads it and links the file to the track', async () => {
    const id = await set(['a', 'f']);
    const started = (await start(id).expect(202)).body.run;
    expect(started).toMatchObject({ setId: id, setName: 'Party', status: 'running', format: 'm4a' });

    const run = await finished(id);
    expect(run).toMatchObject({ status: 'done', error: null, counts: { total: 2, done: 2, skipped: 0, failed: 0 } });
    const [first] = run.items;
    // the official audio: the live version has the same length, the video is too long
    expect(first).toMatchObject({
        platform: 'spotify', id: 'a', status: 'done',
        video: { title: 'Band Song one (Official Audio)', url: expect.stringMatching(/^https:\/\/www\.youtube\.com\/watch\?v=/) },
        fileName: expect.stringMatching(/^Party\/Fake song [^[]*\.m4a$/)
    });
    expect(fs.existsSync(path.join(directory, first.fileName))).toBe(true); // in the folder of the set

    // the set shows it; the track stays a Spotify track
    const { tracks } = await detail(id);
    expect(tracks[0]).toMatchObject({
        platform: 'spotify', id: 'a', title: 'Song one',
        download: { fileName: first.fileName, available: true, youtubeUrl: first.video.url }
    });

    // a second run downloads nothing again
    await start(id).expect(202);
    expect((await finished(id)).counts).toMatchObject({ already: 2, done: 0 });
});

test('a track without a good match is skipped, with the reason and the closest video', async () => {
    const id = await set(['b', 'c', 'd', 'a']);
    await start(id, { format: 'mp3' }).expect(202);
    const run = await finished(id);
    expect(run.counts).toMatchObject({ done: 1, skipped: 3 });
    expect(run.items[0]).toMatchObject({
        status: 'skipped', reason: 'No result has the same length and title', video: null,
        closest: { durationSec: 400, url: expect.stringContaining('youtube.com') }
    });
    expect(run.items[1]).toMatchObject({ status: 'skipped', reason: 'YouTube found nothing for this track' });
    expect(run.items[2]).toMatchObject({ status: 'skipped', reason: 'This track has no length to compare with' });
    expect(run.items[3].fileName).toMatch(/\.mp3$/);
    expect((await detail(id)).tracks.map((t) => Boolean(t.download))).toEqual([false, false, false, true]);
});

test('a failed search or download does not stop the others', async () => {
    const id = await set(['h', 'e', 'a']);
    await start(id).expect(202);
    const run = await finished(id);
    expect(run.items.map((i) => i.status)).toEqual(['failed', 'failed', 'done']);
    expect(run.items[0].reason).toMatch(/Unable to download API page/);
    expect(run.items[1].reason).toMatch(/Video unavailable/);
});

test('without yt-dlp, the run stops at once and says why', async () => {
    process.env.YTDLP_PATH = path.join(root, 'missing-yt-dlp');
    const id = await set(['a', 'f']);
    await start(id).expect(202);
    const run = await finished(id);
    expect(run).toMatchObject({ status: 'done', error: expect.stringMatching(/YTDLP_PATH/) });
    expect(run.items.map((i) => i.status)).toEqual(['failed', 'waiting']);
});

test('cancel during a download: the download is cancelled, the rest is not done', async () => {
    const id = await set(['a', 'g', 'f']);
    await start(id).expect(202);
    await until(async () => (await runOf(id)).items[1].status === 'downloading');

    const res = await request(app).delete(`/api/meta-playlists/${id}/youtube`).set(asUser(me)).expect(200);
    expect(res.body.run.status).toBe('cancelled');
    expect(res.body.run.items.map((i) => i.status)).toEqual(['done', 'cancelled', 'waiting']);
    await until(async () => (await downloads.list(me)).jobs.every((j) => j.status !== 'running'));
    expect((await downloads.list(me)).jobs.find((j) => j.url.includes('slowslowslo')).status).toBe('cancelled');
    // a new run can start
    await start(id).expect(202);
});

test('cancel during a search', async () => {
    const id = await set(['i', 'a']);
    await start(id).expect(202);
    await until(async () => (await runOf(id)).items[0].status === 'searching');
    await request(app).delete(`/api/meta-playlists/${id}/youtube`).set(asUser(me)).expect(200);
    await sleep(100);
    const run = await runOf(id);
    expect(run.items.map((i) => i.status)).toEqual(['cancelled', 'waiting']);
});

test('one run at a time per user; the sets of others are not reachable', async () => {
    const id = await set(['i']);
    const second = await set(['a']);
    await start(id).expect(202);
    expect((await start(second).expect(409)).body.code).toBe('youtube_run_active');

    await start(id, {}, other).expect(404);
    await request(app).get(`/api/meta-playlists/${id}/youtube`).set(asUser(other)).expect(200)
        .then((res) => expect(res.body.run).toBeNull());
    await request(app).delete(`/api/meta-playlists/${id}/youtube`).set(asUser(other)).expect(404);
});

test('refuses a bad format, and works only with a download folder', async () => {
    const id = await set(['a']);
    expect((await start(id, { format: 'wav' }).expect(400)).body.code).toBe('invalid_body');
    delete process.env.DOWNLOAD_DIR;
    expect((await start(id).expect(503)).body.code).toBe('downloads_not_configured');
});

test('downloaded files of the set are left aside', async () => {
    fs.writeFileSync(path.join(directory, 'Mine.m4a'), 'mine');
    const id = await set(['a'], [{ platform: 'local', file: 'Mine.m4a' }]);
    await start(id).expect(202);
    const run = await finished(id);
    expect(run.items.map((i) => i.id)).toEqual(['a']);
    const { tracks } = await detail(id);
    expect(tracks[1]).toMatchObject({ platform: 'local', fileName: 'Mine.m4a' });
    expect(tracks[1].download).toBeUndefined();
});

test('a linked file that is gone shows as not available, and is downloaded again', async () => {
    const id = await set(['a']);
    await start(id).expect(202);
    const { items: [item] } = await finished(id);
    fs.unlinkSync(path.join(directory, item.fileName));

    expect((await detail(id)).tracks[0].download).toMatchObject({ fileName: item.fileName, available: false });
    await start(id).expect(202);
    expect((await finished(id)).counts.done).toBe(1);
    expect((await detail(id)).tracks[0].download.available).toBe(true);
});
