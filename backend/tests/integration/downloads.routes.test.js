require('../helpers/env');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const app = require('../../src/app');
const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const downloads = require('../../src/services/downloadService');
const localFiles = require('../../src/services/localFiles');
const ytdlp = require('../../src/services/ytdlp');
const { parseYoutubeUrl } = require('../../src/utils/youtubeUrl');

const FAKE = path.join(__dirname, '../helpers/fake-ytdlp.js');
const ID = 'aqz-KE-bpKQ';
const SLOW = 'slowslowslo';
const FAIL = 'failfailfai';
const watch = (id) => `https://www.youtube.com/watch?v=${id}`;

const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const get = (userId = 1) => request(app).get('/api/downloads').set(asUser(userId));
const post = (body, userId = 1) => request(app).post('/api/downloads').set(asUser(userId)).send(body);
const del = (id, userId = 1) => request(app).delete(`/api/downloads/${id}`).set(asUser(userId));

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

const jobOf = async (id, userId = 1) => (await get(userId)).body.jobs.find((job) => job.id === id);
const finished = (id, userId = 1) => until(async () => {
    const job = await jobOf(id, userId);
    return job && !['queued', 'running'].includes(job.status) ? job : null;
});
const start = async (body, userId = 1) => (await post(body, userId).expect(202)).body.job;
const download = async (body, userId = 1) => finished((await start(body, userId)).id, userId);

let root;
let directory;
const defaults = { ...downloads.settings };
// the audio files, at the root and one folder down ("<folder>/<file>"), without the staging folder
const files = () => fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .flatMap((entry) => (entry.isDirectory()
        ? fs.readdirSync(path.join(directory, entry.name)).map((name) => `${entry.name}/${name}`)
        : [entry.name]))
    .sort();
const staging = (id) => path.join(directory, '.incomplete', id);

// alive means running: a killed child waiting to be reaped is a zombie
function alive(pid) {
    try {
        return !/\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
    } catch {
        return false;
    }
}

async function startSlow(env = {}) {
    const pidsFile = path.join(root, 'pids.json');
    Object.assign(process.env, { FAKE_YTDLP_PIDS_FILE: pidsFile }, env);
    const job = await start({ url: watch(SLOW) });
    const pids = await until(() => {
        try {
            return JSON.parse(fs.readFileSync(pidsFile, 'utf8'));
        } catch {
            return null;
        }
    });
    return { job, pids };
}

beforeAll(() => {
    initDatabase();
});

beforeEach(() => {
    db.exec('DELETE FROM local_files');
    localFiles.reset();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-downloads-'));
    directory = path.join(root, 'music'); // does not exist yet
    process.env.DOWNLOAD_DIR = directory;
    process.env.YTDLP_PATH = FAKE;
});

afterEach(async () => {
    await downloads.reset();
    Object.assign(downloads.settings, defaults);
    for (const name of ['DOWNLOAD_DIR', 'YTDLP_PATH', 'YTDLP_COOKIES_FILE', 'FAKE_YTDLP_ARGS_FILE', 'FAKE_YTDLP_PIDS_FILE',
        'FAKE_YTDLP_STUBBORN']) {
        delete process.env[name];
    }
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

describe('access and configuration', () => {
    test('needs the internal secret and a user id', async () => {
        await request(app).get('/api/downloads').expect(401);
        await request(app).post('/api/downloads').send({ url: watch(ID) }).expect(401);
        await request(app).delete('/api/downloads/x').expect(401);
        await request(app).get('/api/downloads').set({ 'x-internal-secret': 'test-internal-secret' }).expect(401);
    });

    test.each([undefined, '', 'relative/folder'])('is disabled when DOWNLOAD_DIR is %p', async (value) => {
        if (value === undefined) delete process.env.DOWNLOAD_DIR;
        else process.env.DOWNLOAD_DIR = value;

        const res = await get().expect(200);
        expect(res.body).toEqual({ enabled: false, directory: null, youtubeAccount: null, jobs: [], files: [] });
        const refused = await post({ url: watch(ID) }).expect(503);
        expect(refused.body).toMatchObject({ code: 'downloads_not_configured', error: expect.any(String) });
    });

    test('says where the files go, without creating the folder yet', async () => {
        const res = await get().expect(200);
        expect(res.body).toEqual({ enabled: true, directory, youtubeAccount: null, jobs: [], files: [] });
        expect(fs.existsSync(directory)).toBe(false);
    });
});

describe('files of the folder', () => {
    const listed = async () => (await get().expect(200)).body.files;
    const write = (name, date) => {
        const file = path.join(directory, name);
        fs.writeFileSync(file, 'audio');
        fs.utimesSync(file, new Date(date), new Date(date));
    };

    test('are still listed after a restart', async () => {
        await download({ url: watch(ID) });
        await downloads.reset(); // the jobs are forgotten, like at a restart

        const res = await get().expect(200);
        expect(res.body.jobs).toEqual([]);
        expect(res.body.files).toEqual([
            { name: `Fake song ${ID}.m4a`, size: expect.any(Number), modifiedAt: expect.any(String) }
        ]);
    });

    test('are the audio files only, the most recent first', async () => {
        fs.mkdirSync(path.join(directory, '.incomplete', 'job'), { recursive: true });
        fs.mkdirSync(path.join(directory, 'folder.m4a'));
        fs.writeFileSync(path.join(directory, '.incomplete', 'job', 'partial.m4a'), '');
        write('old.mp3', '2026-01-01T00:00:00Z');
        write('new.M4A', '2026-02-01T00:00:00Z');
        write('cover.jpg', '2026-03-01T00:00:00Z');

        expect(await listed()).toEqual([
            { name: 'new.M4A', size: 5, modifiedAt: '2026-02-01T00:00:00.000Z' },
            { name: 'old.mp3', size: 5, modifiedAt: '2026-01-01T00:00:00.000Z' }
        ]);
    });

    test('are null when the folder cannot be read', async () => {
        fs.writeFileSync(directory, 'not a folder');
        expect(await listed()).toBeNull();
    });
});

describe('listening to a file', () => {
    const listen = (name, userId = 1) => request(app).get('/api/downloads/file').query({ name }).set(asUser(userId))
        .buffer(true).parse((res, done) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => done(null, Buffer.concat(chunks).toString()));
        });
    const NAME = 'Été & co #1 100% [x].m4a';

    beforeEach(() => {
        fs.mkdirSync(directory);
        fs.writeFileSync(path.join(directory, NAME), '0123456789');
    });

    test('needs the internal secret and a user id', async () => {
        await request(app).get('/api/downloads/file').query({ name: NAME }).expect(401);
    });

    test('sends the audio with its type', async () => {
        const res = await listen(NAME).expect(200);
        expect(res.body).toBe('0123456789');
        expect(res.headers['content-type']).toBe('audio/mp4');
        expect(res.headers['accept-ranges']).toBe('bytes');
    });

    test('answers a Range request, and refuses one beyond the end', async () => {
        const part = await listen(NAME).set('Range', 'bytes=2-5').expect(206);
        expect(part.body).toBe('2345');
        expect(part.headers['content-range']).toBe('bytes 2-5/10');

        const beyond = await listen(NAME).set('Range', 'bytes=50-').expect(416);
        expect(beyond.headers['content-range']).toBe('bytes */10');
    });

    test('serves an audio file one folder down (a playlist or a set)', async () => {
        fs.mkdirSync(path.join(directory, 'My set'));
        fs.writeFileSync(path.join(directory, 'My set', NAME), 'in a folder');
        expect((await listen(`My set/${NAME}`).expect(200)).body).toBe('in a folder');
    });

    test('serves nothing but the audio files of the folder and of its folders', async () => {
        fs.writeFileSync(path.join(root, 'outside.mp3'), 'secret');
        fs.mkdirSync(path.join(root, 'elsewhere'));
        fs.writeFileSync(path.join(root, 'elsewhere', 'song.mp3'), 'secret');
        fs.symlinkSync(path.join(root, 'elsewhere'), path.join(directory, 'linked'));
        fs.mkdirSync(path.join(directory, 'set', 'deeper'), { recursive: true });
        fs.writeFileSync(path.join(directory, 'set', 'deeper', 'song.mp3'), 'secret');
        fs.writeFileSync(path.join(directory, 'notes.txt'), 'secret');
        fs.mkdirSync(path.join(directory, '.incomplete'));
        fs.writeFileSync(path.join(directory, '.incomplete', 'partial.mp3'), 'secret');
        fs.mkdirSync(path.join(directory, 'folder.mp3'));
        fs.symlinkSync(path.join(root, 'outside.mp3'), path.join(directory, 'link.mp3'));

        for (const name of ['../outside.mp3', path.join(root, 'outside.mp3'), '..', 'notes.txt',
            '.incomplete/partial.mp3', 'folder.mp3', 'link.mp3', 'missing.mp3', 'a\0.mp3', '', [NAME, NAME],
            'linked/song.mp3', 'set/deeper/song.mp3', 'set/../outside.mp3', 'set\\..\\x.mp3', '/song.mp3', 'set//song.mp3']) {
            const res = await listen(name);
            expect([name, res.status]).toEqual([name, 404]);
            expect(res.body).toContain('file_not_found');
            expect(res.body).not.toContain('secret');
        }
    });

    test('serves nothing when the downloads are not configured', async () => {
        delete process.env.DOWNLOAD_DIR;
        await listen(NAME).expect(404);
    });
});

describe('links', () => {
    const LIST = 'PL1234567890abcdef';

    test.each([
        [`https://www.youtube.com/watch?v=${ID}`, false, watch(ID), false],
        [`  http://youtube.com/watch?v=${ID}&t=42s&si=x\n`, false, watch(ID), false],
        [`https://m.youtube.com/watch?v=${ID}`, false, watch(ID), false],
        [`https://music.youtube.com/watch?v=${ID}`, false, watch(ID), false],
        [`https://youtu.be/${ID}?si=abc`, false, watch(ID), false],
        [`https://www.youtube.com/shorts/${ID}`, false, watch(ID), false],
        [`https://www.youtube.com/live/${ID}?feature=share`, false, watch(ID), false],
        [`https://www.youtube.com/watch?v=${ID}&list=${LIST}`, false, watch(ID), false],
        [`https://www.youtube.com/watch?v=${ID}&list=${LIST}`, true, `https://www.youtube.com/playlist?list=${LIST}`, true],
        [`https://youtu.be/${ID}?list=${LIST}`, true, `https://www.youtube.com/playlist?list=${LIST}`, true],
        [`https://www.youtube.com/watch?v=${ID}&list=RD${ID}`, true, `${watch(ID)}&list=RD${ID}`, true],
        [`https://www.youtube.com/playlist?list=${LIST}`, false, `https://www.youtube.com/playlist?list=${LIST}`, true],
        [`https://www.youtube.com/watch?v=${ID}`, true, watch(ID), false],
        [`https://www.youtube.com/watch?v=${ID}&list=bad%20list`, false, watch(ID), false]
    ])('accepts %s (playlist: %s)', (input, playlist, url, isPlaylist) => {
        expect(parseYoutubeUrl(input, playlist)).toEqual({ url, playlist: isPlaylist });
    });

    test.each([
        undefined,
        42,
        '',
        'not a link',
        '--exec=rm -rf ~',
        `ytsearch:${ID}`,
        'file:///etc/passwd',
        `ftp://youtube.com/watch?v=${ID}`,
        `javascript://youtube.com/watch?v=${ID}`,
        `//youtube.com/watch?v=${ID}`,
        `https:youtube.com/watch?v=${ID}`,
        `https://evil.com/watch?v=${ID}`,
        `https://youtube.com.evil.com/watch?v=${ID}`,
        `https://evil.com/https://youtube.com/watch?v=${ID}`,
        `https://youtube.com@evil.com/watch?v=${ID}`,
        `https://user:pass@youtube.com/watch?v=${ID}`,
        `https://youtube.com:8080/watch?v=${ID}`,
        `https://gaming.youtube.com/watch?v=${ID}`,
        `https://youtube.com./watch?v=${ID}`,
        `https://evil.com\\@youtube.com/watch?v=${ID}`,
        `https://www.youtube.com/watch?v=${ID} --exec id`,
        `https://www.youtube.com/wat\nch?v=${ID}`,
        'https://www.youtube.com/watch?v=short',
        'https://www.youtube.com/watch?v=waytoolongvideoid',
        'https://www.youtube.com/watch?v=abc%3Bid%3Babc',
        'https://www.youtube.com/watch',
        `https://www.youtube.com/watch?list=${LIST}`,
        'https://www.youtube.com/playlist',
        'https://www.youtube.com/playlist?list=a%26b',
        `https://www.youtube.com/playlist?list=${'a'.repeat(65)}`,
        'https://www.youtube.com/@channel',
        `https://www.youtube.com/redirect?q=https://evil.com&v=${ID}`,
        `https://www.youtube.com/shorts/${ID}/extra`,
        `https://youtu.be/${ID}/extra`,
        `https://youtu.be/../${'a'.repeat(3000)}`
    ])('refuses %p', async (input) => {
        expect(parseYoutubeUrl(input)).toBeNull();
        const res = await post({ url: input }).expect(400);
        expect(res.body).toMatchObject({ code: 'invalid_url', error: expect.any(String) });
    });

    test('refuses a list id that is not valid when the list is asked for', () => {
        expect(parseYoutubeUrl(`${watch(ID)}&list=bad%20list`, true)).toBeNull();
    });

    test.each([
        ['an array', [watch(ID)]],
        ['an unknown format', { url: watch(ID), format: 'flac' }],
        ['a null format', { url: watch(ID), format: null }],
        ['a playlist that is not a boolean', { url: watch(ID), playlist: 'true' }]
    ])('refuses %s', async (label, body) => {
        const res = await post(body).expect(400);
        expect(res.body.code).toBe('invalid_body');
        expect((await get()).body.jobs).toEqual([]);
    });

    test('refuses a request without a body', async () => {
        const res = await request(app).post('/api/downloads').set(asUser(1)).expect(400);
        expect(res.body.code).toBe('invalid_body');
    });
});

describe('downloading', () => {
    test('saves the audio file, in m4a by default, and removes the temporary folder', async () => {
        const created = await start({ url: `https://youtu.be/${ID}?si=tracking` });
        expect(created).toEqual({
            id: expect.any(String), url: watch(ID), format: 'm4a', playlist: false,
            status: expect.stringMatching(/^(queued|running)$/), progress: expect.any(Number), title: null, source: null,
            itemIndex: null, itemCount: null, files: [], error: null,
            createdAt: expect.any(String), finishedAt: null
        });

        const job = await finished(created.id);
        const name = `Fake song ${ID}.m4a`;
        expect(job).toMatchObject({
            status: 'done', progress: 100, title: `Fake song ${ID}`, files: [name], error: null,
            itemIndex: null, itemCount: null, finishedAt: expect.any(String)
        });
        expect(files()).toEqual([name]);
    });

    test('passes the canonical link to yt-dlp after "--", into a folder of the job', async () => {
        process.env.FAKE_YTDLP_ARGS_FILE = path.join(root, 'args.json');
        const job = await download({ url: `https://youtu.be/${ID}?list=PLabc`, format: 'mp3' });

        const args = JSON.parse(fs.readFileSync(process.env.FAKE_YTDLP_ARGS_FILE, 'utf8'));
        expect(args.slice(-2)).toEqual(['--', watch(ID)]);
        expect(args).toEqual(expect.arrayContaining(['--ignore-config', '--no-playlist', '--windows-filenames', '--no-mtime',
            `node:${process.execPath}`, 'bestaudio/best']));
        expect(args[args.indexOf('--paths') + 1]).toBe(staging(job.id));
        expect(args).not.toContain('--playlist-items');
        expect(args).not.toContain('--cookies');
        expect(job.files).toEqual([`Fake song ${ID}.mp3`]);
    });

    describe('with the cookies of a YouTube account', () => {
        const cookie = (name, domain = '.youtube.com') => `${domain}\tTRUE\t/\tTRUE\t2000000000\t${name}\tvalue`;
        const HEADER = '# Netscape HTTP Cookie File';
        const use = (content) => {
            process.env.YTDLP_COOKIES_FILE = path.join(root, 'cookies.txt');
            if (content !== undefined) fs.writeFileSync(process.env.YTDLP_COOKIES_FILE, content);
        };

        test('gives them to yt-dlp, and says what audio YouTube gave', async () => {
            use([HEADER, `#HttpOnly_${cookie('LOGIN_INFO')}`, cookie('__Secure-3PAPISID'), ''].join('\r\n'));
            process.env.FAKE_YTDLP_ARGS_FILE = path.join(root, 'args.json');
            const job = await download({ url: watch(ID) });

            const args = JSON.parse(fs.readFileSync(process.env.FAKE_YTDLP_ARGS_FILE, 'utf8'));
            expect(args[args.indexOf('--cookies') + 1]).toBe(process.env.YTDLP_COOKIES_FILE);
            expect(args).toContain('youtube:player_client=default,web_music');
            expect(job).toMatchObject({ status: 'done', source: { codec: 'AAC', kbps: 256 } });
            const { body } = await get();
            expect(body.youtubeAccount).toBe('ready');
            expect(JSON.stringify(body)).not.toContain('cookies.txt');
        });

        test.each([
            ['missing', undefined],
            ['invalid', '[{"name":"LOGIN_INFO"}]'],
            ['invalid', [HEADER, cookie('SAPISID')].join('\n')], // signed out
            ['invalid', [HEADER, cookie('SAPISID', '.notyoutube.com'), cookie('LOGIN_INFO', '.notyoutube.com')].join('\n')]
        ])('still downloads, without them, when the file is %s', async (status, content) => {
            use(content);
            const job = await download({ url: watch(ID) });
            expect(job).toMatchObject({ status: 'done', source: { codec: 'AAC', kbps: 130 } });
            expect((await get()).body.youtubeAccount).toBe(status);
            expect(fs.existsSync(process.env.YTDLP_COOKIES_FILE)).toBe(content !== undefined);
        });
    });

    test('caps a playlist at 200 videos', () => {
        const args = ytdlp.buildArgs({ url: watch(ID), format: 'm4a', playlist: true, directory: '/x' });
        expect(args).toEqual(expect.arrayContaining(['--yes-playlist', '--playlist-items', '1:200']));
    });

    test('never overwrites a file of the same name: the new one gets "(2)"', async () => {
        const name = `Fake song ${ID}.m4a`;
        fs.mkdirSync(directory);
        fs.writeFileSync(path.join(directory, name), 'tags edited by hand');

        const job = await download({ url: watch(ID) });
        expect(job).toMatchObject({ status: 'done', files: [`Fake song ${ID} (2).m4a`], error: null });
        expect(fs.readFileSync(path.join(directory, name), 'utf8')).toBe('tags edited by hand');
        expect(files()).toEqual([`Fake song ${ID} (2).m4a`, name]);
    });

    test('keeps the file already there when the same video is downloaded again', async () => {
        await download({ url: watch(ID) });
        const job = await download({ url: watch(ID) });
        expect(job).toMatchObject({ status: 'done', files: [`Fake song ${ID}.m4a`] });
        expect(files()).toEqual([`Fake song ${ID}.m4a`]);
    });

    test('names the file after the title only, and notes its video in the database', async () => {
        await download({ url: watch('sametitle01') });
        const job = await download({ url: watch('sametitle02') });
        expect(job.files).toEqual(['Same title (2).m4a']);
        expect(files()).toEqual(['Same title (2).m4a', 'Same title.m4a']);
        expect(db.prepare('SELECT name, video_id FROM local_files ORDER BY name').all()).toEqual([
            { name: 'Same title (2).m4a', video_id: 'sametitle02' },
            { name: 'Same title.m4a', video_id: 'sametitle01' }
        ]);
    });

    test('keeps the m4a when the mp3 of the same video is downloaded', async () => {
        await download({ url: watch(ID) });
        await download({ url: watch(ID), format: 'mp3' });
        expect(files()).toEqual([`Fake song ${ID}.m4a`, `Fake song ${ID}.mp3`]);
    });

    test.each(['EPERM', 'ENOTSUP'])('renames when a hard link is refused (%s)', async (code) => {
        jest.spyOn(fs.promises, 'link').mockRejectedValue(Object.assign(new Error(code), { code }));
        const job = await download({ url: watch(ID) });
        const name = `Fake song ${ID}.m4a`;
        expect(job).toMatchObject({ status: 'done', files: [name] });
        expect(fs.readFileSync(path.join(directory, name), 'utf8')).toBe(`fake m4a audio of ${ID}`);
        expect(files()).toEqual([name]);

        // the rename does not overwrite either
        const source = path.join(root, 'new');
        fs.writeFileSync(source, 'new content');
        expect(await downloads.moveWithoutOverwrite(source, path.join(directory, name))).toBe(false);
        expect(fs.readFileSync(path.join(directory, name), 'utf8')).toBe(`fake m4a audio of ${ID}`);
    });

    test('says so when the file cannot be saved, and leaves nothing behind', async () => {
        jest.spyOn(fs.promises, 'link').mockRejectedValue(Object.assign(new Error('no'), { code: 'EPERM' }));
        jest.spyOn(fs.promises, 'rename').mockRejectedValue(Object.assign(new Error('full'), { code: 'ENOSPC' }));
        const job = await download({ url: watch(ID) });
        expect(job).toMatchObject({ status: 'error', files: [] });
        expect(job.error).toBe('The audio could not be saved in the download folder');
        expect(files()).toEqual([]);
    });

    test('reports the error of yt-dlp, without crashing', async () => {
        const job = await download({ url: watch(FAIL) });
        expect(job).toMatchObject({ status: 'error', error: 'Video unavailable', files: [] });
        expect(job.finishedAt).toEqual(expect.any(String));
        expect(files()).toEqual([]);
    });

    test('says clearly that yt-dlp is missing', async () => {
        process.env.YTDLP_PATH = path.join(root, 'nope', 'yt-dlp');
        const job = await download({ url: watch(ID) });
        expect(job.status).toBe('error');
        expect(job.error).toBe('yt-dlp was not found. Install it or set YTDLP_PATH.');
        expect(job.error).not.toContain(root);
        expect(files()).toEqual([]);
    });

    test('reports a download folder that cannot be created', async () => {
        fs.writeFileSync(path.join(root, 'file'), '');
        process.env.DOWNLOAD_DIR = path.join(root, 'file', 'music');
        const job = await download({ url: watch(ID) });
        expect(job).toMatchObject({ status: 'error', error: 'The download folder cannot be written to' });
    });

    test('downloads a whole playlist into a folder named after it', async () => {
        const job = await download({ url: 'https://www.youtube.com/playlist?list=PLgood' });
        expect(job).toMatchObject({
            status: 'done', playlist: true, itemIndex: 2, itemCount: 2, error: null, progress: 100,
            title: 'Fake playlist PLgood'
        });
        expect(job.files).toEqual([
            'Fake playlist PLgood/Fake song playlist001.m4a', 'Fake playlist PLgood/Fake song playlist002.m4a'
        ]);
        expect(files()).toEqual(job.files);
        expect((await get()).body.files.map((f) => f.name).sort()).toEqual(job.files);

        // again: the same folder, the files already there are kept
        const again = await download({ url: 'https://www.youtube.com/playlist?list=PLgood' });
        expect(again.files).toEqual(job.files);
        expect(files()).toEqual(job.files);
    });

    test('never writes through a link named like the playlist folder', async () => {
        fs.mkdirSync(directory);
        fs.mkdirSync(path.join(root, 'elsewhere'));
        fs.symlinkSync(path.join(root, 'elsewhere'), path.join(directory, 'Fake playlist PLgood'));
        const job = await download({ url: 'https://www.youtube.com/playlist?list=PLgood' });
        expect(job).toMatchObject({ status: 'error', files: [] });
        expect(fs.readdirSync(path.join(root, 'elsewhere'))).toEqual([]);
    });

    test('makes folder names that are safe on every system', () => {
        expect(downloads.folderName('AC/DC: Live?')).toBe('AC⧸DC： Live？');
        expect(downloads.folderName('  ..hidden  ')).toBe('hidden');
        expect(downloads.folderName('My set. ')).toBe('My set');
        expect(downloads.folderName('a\u0001b')).toBe('ab');
        expect(downloads.folderName('x'.repeat(150))).toHaveLength(100);
        for (const empty of ['', '...', 'CON', 'nul.txt', null]) expect(downloads.folderName(empty)).toBeNull();
    });

    test('keeps what succeeded when some videos of a playlist fail', async () => {
        const job = await download({ url: 'https://www.youtube.com/playlist?list=PLfail' });
        expect(job).toMatchObject({ status: 'done', error: '1 video could not be downloaded', itemCount: 3 });
        expect(job.files).toEqual([
            'Fake playlist PLfail/Fake song playlist001.m4a', 'Fake playlist PLfail/Fake song playlist002.m4a'
        ]);
        expect(files()).toEqual(job.files);
    });

    test('does not stop a silent yt-dlp that is still writing, like during a long conversion', async () => {
        downloads.settings.idleTimeoutMs = 300;
        const job = await start({ url: watch(SLOW) });
        const part = path.join(staging(job.id), `Fake song ${SLOW}.m4a.part`);
        await until(() => fs.existsSync(part));
        for (let i = 0; i < 12; i++) {
            fs.appendFileSync(part, 'more');
            await sleep(100);
        }
        expect((await jobOf(job.id)).status).toBe('running');
        expect(await finished(job.id)).toMatchObject({ error: 'yt-dlp stopped responding and was stopped' });
    });

    test('stops a yt-dlp that prints nothing any more', async () => {
        downloads.settings.idleTimeoutMs = 700;
        const job = await download({ url: watch(SLOW) });
        expect(job).toMatchObject({ status: 'error', error: 'yt-dlp stopped responding and was stopped' });
        expect(files()).toEqual([]);
    });
});

describe('reading the output', () => {
    test('keeps a "|" in a title and understands missing values', () => {
        expect(ytdlp.parseLine('PF|title|id|A | B')).toEqual({ type: 'title', title: 'A | B' });
        expect(ytdlp.parseLine('PF|progress|id|  45.5%|NA|NA'))
            .toEqual({ type: 'progress', percent: 45.5, itemIndex: null, itemCount: null });
        expect(ytdlp.parseLine('PF|progress|id|N/A%|3|12'))
            .toEqual({ type: 'progress', percent: null, itemIndex: 3, itemCount: 12 });
        expect(ytdlp.parseLine('PF|file|abcdefghijk|/a/b|c.m4a'))
            .toEqual({ type: 'file', videoId: 'abcdefghijk', filepath: '/a/b|c.m4a' });
        expect(ytdlp.parseLine('PF|file|NA|/a/b.m4a')).toEqual({ type: 'file', videoId: null, filepath: '/a/b.m4a' });
        expect(ytdlp.parseLine('[download] 10%')).toBeNull();
    });

    test('removes server paths and links from error messages', () => {
        const message = ytdlp.readableError(
            "ERROR: unable to open for writing: [Errno 13] Permission denied: '/mnt/c/My Music/x [id].part'; "
            + 'please report this issue on https://github.com/yt-dlp', ['/mnt/c/My Music']);
        expect(message).not.toMatch(/mnt|github|report/);
        expect(message).toContain('Permission denied');
        expect(ytdlp.readableError('ERROR: cannot read /home/someone/secret/file')).toBe('cannot read ...');
        expect(ytdlp.readableError(`ERROR: ${'x'.repeat(900)}`).length).toBeLessThanOrEqual(200);
    });
});

describe('cancel, queue and users', () => {
    test('cancels a running download: yt-dlp and its children are killed', async () => {
        const { job, pids } = await startSlow();
        const running = await until(async () => {
            const current = await jobOf(job.id);
            return current.progress > 0 ? current : null;
        });
        expect(running).toMatchObject({ status: 'running', title: `Fake song ${SLOW}` });
        expect(pids.every(alive)).toBe(true);

        const res = await del(job.id).expect(200);
        expect(res.body.job).toMatchObject({ status: 'cancelled', finishedAt: expect.any(String), error: null });
        await until(() => !pids.some(alive) && !fs.existsSync(staging(job.id)));
        expect(await jobOf(job.id)).toMatchObject({ status: 'cancelled' });
        expect(files()).toEqual([]);

        // a second DELETE removes it from the list
        await del(job.id).expect(200);
        expect((await get()).body.jobs).toEqual([]);
        await del(job.id).expect(404);
    });

    test('kills with SIGKILL what ignores SIGTERM', async () => {
        downloads.settings.killGraceMs = 200;
        const { job, pids } = await startSlow({ FAKE_YTDLP_STUBBORN: '1' });
        await del(job.id).expect(200);
        await until(() => !pids.some(alive) && !fs.existsSync(staging(job.id)));
    });

    test('shutdown leaves no process and no temporary file', async () => {
        downloads.settings.shutdownGraceMs = 200;
        const { job, pids } = await startSlow({ FAKE_YTDLP_STUBBORN: '1' });
        const waiting = await start({ url: watch(ID) });
        await downloads.shutdown();
        await until(() => !pids.some(alive));
        expect(fs.existsSync(staging(job.id))).toBe(false);
        expect((await jobOf(waiting.id)).status).toBe('cancelled');
        expect(files()).toEqual([]);
    });

    test('keeps the finished files of a cancelled playlist', async () => {
        const job = await start({ url: 'https://www.youtube.com/playlist?list=PLslow' });
        await until(async () => (await jobOf(job.id)).files.length === 2);
        const res = await del(job.id).expect(200);
        expect(res.body.job).toMatchObject({ status: 'cancelled', itemCount: 3 });
        await until(() => !fs.existsSync(staging(job.id)));
        expect(files()).toHaveLength(2);

        await del(job.id).expect(200); // forgetting the job does not delete the audio
        expect(files()).toHaveLength(2);
    });

    test('runs one download at a time, newest first in the list', async () => {
        const slow = await start({ url: watch(SLOW) });
        const second = await start({ url: watch(ID) });
        const third = await start({ url: watch('bbbbbbbbbbb') });
        await sleep(300);

        const { jobs } = (await get()).body;
        expect(jobs.map((j) => j.id)).toEqual([third.id, second.id, slow.id]);
        expect(jobs.map((j) => j.status)).toEqual(['queued', 'queued', 'running']);

        // cancel a waiting one, then the running one: the next starts
        expect((await del(third.id).expect(200)).body.job.status).toBe('cancelled');
        await del(slow.id).expect(200);
        expect((await finished(second.id)).status).toBe('done');
        expect((await jobOf(third.id)).status).toBe('cancelled');
        expect(files()).toEqual([`Fake song ${ID}.m4a`]);
    });

    test('refuses more than 20 unfinished jobs per user', async () => {
        for (let i = 0; i < downloads.MAX_UNFINISHED; i++) await start({ url: watch(SLOW) });
        const refused = await post({ url: watch(ID) }).expect(409);
        expect(refused.body.code).toBe('queue_full');
        await post({ url: watch(ID) }, 2).expect(202);
    });

    test('keeps a bounded number of finished jobs', async () => {
        const first = await start({ url: watch(SLOW) });
        const ids = [];
        // cancelled while waiting: finished at once
        for (let i = 0; i < downloads.MAX_FINISHED + 2; i++) {
            const job = await start({ url: watch(ID) });
            ids.push(job.id);
            await del(job.id).expect(200);
        }
        const { jobs } = (await get()).body;
        expect(jobs).toHaveLength(downloads.MAX_FINISHED + 1);
        expect(jobs.map((j) => j.id)).toContain(first.id);
        expect(jobs.map((j) => j.id)).not.toContain(ids[0]);
    });

    test('a user only sees and cancels their own downloads', async () => {
        const job = await start({ url: watch(SLOW) });
        expect((await get(2)).body.jobs).toEqual([]);
        const res = await del(job.id, 2).expect(404);
        expect(res.body.code).toBe('download_not_found');
        expect((await jobOf(job.id)).status).toBe('running');
    });
});
