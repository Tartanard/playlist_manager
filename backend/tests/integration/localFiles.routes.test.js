require('../helpers/env');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const playlistModel = require('../../src/models/playlistModel');
const localFiles = require('../../src/services/localFiles');

const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const file = (name) => ({ platform: 'local', file: name });
const sha = (content) => crypto.createHash('sha256').update(content).digest('hex');

const SONG = 'Song [abcdefghijk].m4a';
const OTHER = 'Other.mp3';

let me;
let other;
let root;
let directory;

const create = (body, userId = me) => request(app).post('/api/meta-playlists').set(asUser(userId)).send(body);
const add = (id, tracks, userId = me) =>
    request(app).post(`/api/meta-playlists/${id}/tracks`).set(asUser(userId)).send({ tracks });
const detail = (id, userId = me) => request(app).get(`/api/meta-playlists/${id}`).set(asUser(userId));
const write = (name, content) => fs.writeFileSync(path.join(directory, name), content);
const setWith = async (tracks) => (await create({ name: 'Set', tracks }).expect(201)).body.playlist.id;

beforeAll(() => {
    initDatabase();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'playlist-finder-local-'));
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec('DELETE FROM users; DELETE FROM tracks; DELETE FROM local_files;');
    me = userModel.createUser('me@example.com', 'me');
    other = userModel.createUser('other@example.com', 'other');
    directory = fs.mkdtempSync(path.join(root, 'downloads-'));
    process.env.DOWNLOAD_DIR = directory;
    localFiles.reset();
    write(SONG, 'song audio');
    write(OTHER, 'other audio');
});

afterAll(() => {
    delete process.env.DOWNLOAD_DIR;
    fs.rmSync(root, { recursive: true, force: true });
    jest.restoreAllMocks();
});

test('a downloaded file is added by its name and identified by its content', async () => {
    const id = await setWith([file(SONG)]);
    const { body } = await detail(id).expect(200);
    expect(body.tracks).toEqual([expect.objectContaining({
        platform: 'local',
        id: sha('song audio'),
        title: 'Song',
        fileName: SONG,
        externalUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
        artist: null,
        available: true,
        position: 0
    })]);

    const added = await add(id, [file(OTHER)]).expect(200);
    expect(added.body).toMatchObject({ added: 1, duplicates: 0, playlist: { trackCount: 2 } });
    const tracks = (await detail(id)).body.tracks;
    // a file that is not a download keeps its whole name as title, and has no link
    expect(tracks[1]).toMatchObject({ title: 'Other', fileName: OTHER, externalUrl: null, available: true });
});

test('sets mix downloaded files with platform tracks, which can be moved and removed', async () => {
    playlistModel.syncPlaylists(me, 'spotify', [{ externalId: 'p1', name: 'Mine' }]);
    const row = playlistModel.findRow(me, 'spotify', 'p1');
    playlistModel.replacePlaylistTracks(row.id, 'spotify', {
        accessible: true,
        tracks: [{ externalId: 'a', title: 'Title a', artist: 'A', position: 0 }]
    });

    const id = await setWith([{ platform: 'spotify', id: 'a' }, file(SONG)]);
    const local = sha('song audio');
    await request(app).put(`/api/meta-playlists/${id}/reorder`).set(asUser(me))
        .send({ platform: 'local', id: local, position: 0 }).expect(200);
    expect((await detail(id)).body.tracks.map((t) => t.platform)).toEqual(['local', 'spotify']);

    await request(app).delete(`/api/meta-playlists/${id}/tracks/local/${local}`).set(asUser(me)).expect(200);
    expect((await detail(id)).body.tracks.map((t) => t.id)).toEqual(['a']);

    // the sources stay platform playlists
    await request(app).post(`/api/meta-playlists/${id}/sources`).set(asUser(me))
        .send({ sources: [file(SONG)] }).expect(400);
});

test('the same content is a duplicate, whatever its name', async () => {
    write('Copy.m4a', 'song audio');
    const id = await setWith([file(SONG)]);
    expect((await add(id, [file('Copy.m4a'), file(SONG), file(OTHER)]).expect(200)).body)
        .toMatchObject({ added: 1, duplicates: 2 });
});

test.each([
    ['a path', '../secret.m4a'],
    ['a file two folders down', 'sub/deeper/song.m4a'],
    ['a file of the staging folder', '.incomplete/song.m4a'],
    ['a file through a folder link', 'linked/song.m4a'],
    ['a folder', 'sub'],
    ['an absolute path', '/etc/passwd'],
    ['a file that is not audio', 'notes.txt'],
    ['a missing file', 'missing.m4a'],
    ['a hidden staging folder', '.incomplete']
])('only audio files of the folder can be added: not %s', async (_, name) => {
    fs.mkdirSync(path.join(directory, 'sub/deeper'), { recursive: true });
    write('sub/deeper/song.m4a', 'nested');
    fs.mkdirSync(path.join(directory, '.incomplete'));
    write('.incomplete/song.m4a', 'partial');
    fs.mkdirSync(path.join(root, 'elsewhere'), { recursive: true });
    fs.writeFileSync(path.join(root, 'elsewhere/song.m4a'), 'outside');
    fs.symlinkSync(path.join(root, 'elsewhere'), path.join(directory, 'linked'));
    write('notes.txt', 'text');
    fs.writeFileSync(path.join(root, 'secret.m4a'), 'secret');
    const id = await setWith([]);

    const res = await add(id, [file(name)]).expect(404);
    expect(res.body.code).toBe('file_not_found');
    expect(res.body.error).not.toContain(directory);
    expect((await detail(id)).body.tracks).toEqual([]);
});

test('a file of a folder (playlist or set) is added by its path, and shown by its title', async () => {
    fs.mkdirSync(path.join(directory, 'My set'));
    write('My set/Track.m4a', 'track in a folder');
    const id = await setWith([file('My set/Track.m4a')]);
    expect((await detail(id)).body.tracks[0]).toMatchObject({
        id: sha('track in a folder'), title: 'Track', fileName: 'My set/Track.m4a', available: true
    });

    // moved to the root: still found
    fs.renameSync(path.join(directory, 'My set/Track.m4a'), path.join(directory, 'Track.m4a'));
    expect((await detail(id)).body.tracks[0]).toMatchObject({ fileName: 'Track.m4a', available: true });
});

test('a symbolic link is not added, even to an audio file of the folder', async () => {
    fs.symlinkSync(path.join(directory, SONG), path.join(directory, 'link.m4a'));
    const id = await setWith([]);
    await add(id, [file('link.m4a')]).expect(404);
});

test.each([
    [{ platform: 'local' }],
    [{ platform: 'local', file: '' }],
    [{ platform: 'local', file: 'x'.repeat(513) }],
    [{ platform: 'local', file: 42 }]
])('refuses a malformed file reference: %j', async (ref) => {
    expect((await create({ name: 'Set', tracks: [ref] }).expect(400)).body.code).toBe('invalid_body');
});

test('nothing is added when the downloads are not configured', async () => {
    const id = await setWith([]);
    delete process.env.DOWNLOAD_DIR;
    await add(id, [file(SONG)]).expect(404);
    // and a set holding files still opens: they are shown as not found
    process.env.DOWNLOAD_DIR = directory;
    await add(id, [file(SONG)]).expect(200);
    delete process.env.DOWNLOAD_DIR;
    expect((await detail(id).expect(200)).body.tracks[0]).toMatchObject({ fileName: SONG, available: false });
});

test('a renamed file is still found, under its new name', async () => {
    const id = await setWith([file(SONG)]);
    fs.renameSync(path.join(directory, SONG), path.join(directory, 'Renamed.m4a'));
    expect((await detail(id)).body.tracks[0]).toMatchObject({ title: 'Renamed', fileName: 'Renamed.m4a', available: true });
    // its new name is remembered
    expect(db.prepare('SELECT name FROM local_files').pluck().all()).toEqual(['Renamed.m4a']);
});

test('a file keeps its YouTube link once renamed: the video is noted in the database', async () => {
    const id = await setWith([file(SONG), file(OTHER)]);
    fs.renameSync(path.join(directory, SONG), path.join(directory, 'Song.m4a'));
    db.prepare('UPDATE local_files SET video_id = ? WHERE name = ?').run('zyxwvutsrqp', OTHER);
    const { tracks } = (await detail(id)).body;
    expect(tracks[0]).toMatchObject({
        title: 'Song', fileName: 'Song.m4a', externalUrl: 'https://www.youtube.com/watch?v=abcdefghijk'
    });
    expect(tracks[1]).toMatchObject({ externalUrl: 'https://www.youtube.com/watch?v=zyxwvutsrqp' });
});

test('a file whose tags were edited is still found, by its name', async () => {
    const id = await setWith([file(SONG)]);
    write(SONG, 'song audio with other tags');
    const { tracks } = (await detail(id)).body;
    expect(tracks[0]).toMatchObject({ id: sha('song audio'), fileName: SONG, available: true });
});

test('a file that is gone is shown as not found, with its last name, and not removed', async () => {
    const id = await setWith([file(SONG), file(OTHER)]);
    fs.unlinkSync(path.join(directory, SONG));
    const { body } = await detail(id).expect(200);
    expect(body.playlist.trackCount).toBe(2);
    expect(body.tracks[0]).toMatchObject({
        platform: 'local', title: 'Song', fileName: SONG, available: false,
        // the link stays: the video can be downloaded again
        externalUrl: 'https://www.youtube.com/watch?v=abcdefghijk'
    });
    expect(body.tracks[1]).toMatchObject({ fileName: OTHER, available: true });

    // back in the folder: found again
    write(SONG, 'song audio');
    expect((await detail(id)).body.tracks[0].available).toBe(true);
});

test('another user can add the same files, but not see my sets', async () => {
    const id = await setWith([file(SONG)]);
    await detail(id, other).expect(404);
    await add(id, [file(OTHER)], other).expect(404);
    const theirs = (await create({ name: 'Theirs', tracks: [file(SONG)] }, other).expect(201)).body.playlist.id;
    expect((await detail(theirs, other)).body.tracks[0]).toMatchObject({ fileName: SONG, available: true });
});

test('the search of the platform tracks is not changed by the files of a set', async () => {
    await setWith([file(SONG)]);
    const res = await request(app).get('/api/playlists/search?q=song').set(asUser(me)).expect(200);
    expect(res.body.tracks).toEqual([]);
});
