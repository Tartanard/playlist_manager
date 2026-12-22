const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ytdlp = require('./ytdlp');
const { parseYoutubeUrl } = require('../utils/youtubeUrl');
const logger = require('../utils/logger');

/**
 * Audio downloads from YouTube links. The jobs are kept IN MEMORY (lost at restart), run one
 * at a time, and are only visible to the user who asked for them. The audio files themselves are
 * read from DOWNLOAD_DIR, so they stay listed after a restart (the folder is shared by all users).
 *
 * Each job downloads into its own folder, DOWNLOAD_DIR/.incomplete/<job id>: yt-dlp may reuse
 * and delete a file with the same name it finds next to it. Only finished audio files are then
 * moved into DOWNLOAD_DIR, and an existing file is never overwritten (its tags may have been edited).
 * A file is named after the video title only; its video id is kept in the database (localFiles).
 * A playlist goes into a folder named after it, and so do the tracks of a set: the files are at the
 * root of DOWNLOAD_DIR or one folder down, and a file is named by its path from there, "<folder>/<file>".
 */

class DownloadError extends Error {
    constructor(message, status, code) {
        super(message);
        this.name = 'DownloadError';
        this.status = status;
        this.code = code;
    }
}

const FORMATS = ['m4a', 'mp3'];
const STAGING = '.incomplete';
const MAX_UNFINISHED = 20; // per user
const MAX_FINISHED = 50; // per user

const settings = {
    idleTimeoutMs: 10 * 60 * 1000, // yt-dlp prints and writes nothing: it hangs
    killGraceMs: 5000, // between SIGTERM and SIGKILL
    shutdownGraceMs: 2000
};

const jobsByUser = new Map(); // userId -> records, oldest first
const queue = []; // records waiting, all users
let current = null; // { record, staging, finished: Promise }
let stopping = false;

const isUnfinished = (record) => record.job.status === 'queued' || record.job.status === 'running';

/** DOWNLOAD_DIR (read at each call), or null when the downloads are not configured */
function downloadDirectory() {
    const configured = process.env.DOWNLOAD_DIR?.trim();
    if (!configured) return null;
    if (!path.isAbsolute(configured)) {
        logger.warn('[Downloads] DOWNLOAD_DIR is ignored: it must be an absolute path');
        return null;
    }
    return path.resolve(configured);
}

const view = ({ job }) => ({ ...job, files: [...job.files] });

const isAudio = (name) => FORMATS.includes(path.extname(name).slice(1).toLowerCase());
const fileNotFound = () => new DownloadError('File not found', 404, 'file_not_found');

// what --windows-filenames of yt-dlp puts in place of these characters, for the files
const LOOKALIKES = { '"': '＂', '*': '＊', ':': '：', '<': '＜', '>': '＞', '?': '？', '|': '｜', '/': '⧸', '\\': '⧹' };
const MAX_FOLDER_LENGTH = 100;

/**
 * The folder of a playlist or a set, from its name: one level, never hidden (".incomplete"),
 * valid on Windows too. null when nothing is left.
 */
function folderName(text) {
    const name = Array.from(String(text ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/["*:<>?|/\\]/g, (c) => LOOKALIKES[c])
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\.+/, ''))
        .slice(0, MAX_FOLDER_LENGTH)
        .join('')
        .replace(/[. ]+$/, '');
    if (!name || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name)) return null;
    return name;
}

/** A folder of the download folder that holds files: neither hidden nor a link */
const isFolder = (entry) => entry.isDirectory() && !entry.name.startsWith('.');

/** "<file>" or "<folder>/<file>" -> its parts, or null for any other path */
function nameParts(name) {
    if (typeof name !== 'string' || name.includes('\0') || name.includes('\\')) return null;
    const parts = name.split('/');
    if (parts.length > 2 || parts.some((part) => !part || part === '.' || part === '..')) return null;
    if (parts.length === 2 && parts[0].startsWith('.')) return null; // .incomplete
    return isAudio(parts[parts.length - 1]) ? parts : null;
}

/**
 * An audio file at the root of the download folder or in one of its folders, the only files that
 * can be listened to: no other path, no link to somewhere else.
 * @param {string} name - "<file>" or "<folder>/<file>"
 * @returns {Promise<{directory: string, name: string}>}
 */
async function findFile(name) {
    const directory = downloadDirectory();
    const parts = nameParts(name);
    if (directory && parts) {
        const folder = parts.length === 2 ? await fs.promises.lstat(path.join(directory, parts[0])).catch(() => null) : null;
        const stats = parts.length === 1 || folder?.isDirectory()
            ? await fs.promises.lstat(path.join(directory, ...parts)).catch(() => null)
            : null;
        if (stats?.isFile()) return { directory, name };
    }
    throw fileNotFound();
}

/** Audio files of one folder, with their name from the download folder */
async function audioFiles(directory, folder) {
    const entries = await fs.promises.readdir(folder ? path.join(directory, folder) : directory, { withFileTypes: true });
    return Promise.all(entries.map(async (entry) => {
        if (!entry.isFile() || !isAudio(entry.name)) return null;
        const name = folder ? `${folder}/${entry.name}` : entry.name;
        try {
            const { size, mtime } = await fs.promises.stat(path.join(directory, name));
            return { name, size, modifiedAt: mtime.toISOString() };
        } catch {
            return null; // removed in the meantime
        }
    }));
}

/**
 * Audio files at the root of the download folder and in its folders (one level), most recently
 * modified first. name: "<file>" or "<folder>/<file>".
 * @returns {Promise<Array<{name: string, size: number, modifiedAt: string}>|null>} null: unreadable folder
 */
async function listFiles(directory) {
    let entries;
    try {
        entries = await fs.promises.readdir(directory, { withFileTypes: true });
    } catch (error) {
        if (error.code === 'ENOENT') return []; // created by the first download
        logger.warn('[Downloads] Cannot read the download folder', { error: error.message });
        return null;
    }

    const lists = await Promise.all([
        audioFiles(directory, null).catch(() => []),
        ...entries.filter(isFolder).map((entry) => audioFiles(directory, entry.name).catch(() => [])) // removed meanwhile
    ]);
    return lists.flat().filter(Boolean).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

async function list(userId) {
    const directory = downloadDirectory();
    if (!directory) return { enabled: false, directory: null, youtubeAccount: null, jobs: [], files: [] };
    // the jobs first: the files of a job seen as done (the last poll) are then in the folder
    const jobs = (jobsByUser.get(userId) ?? []).map(view).reverse();
    return { enabled: true, directory, youtubeAccount: ytdlp.cookies().status, jobs, files: await listFiles(directory) };
}

function readRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new DownloadError('A JSON object is expected', 400, 'invalid_body');
    }
    const { url, format = 'm4a', playlist = false } = body;
    if (!FORMATS.includes(format)) {
        throw new DownloadError(`format must be one of: ${FORMATS.join(', ')}`, 400, 'invalid_body');
    }
    if (typeof playlist !== 'boolean') {
        throw new DownloadError('playlist must be true or false', 400, 'invalid_body');
    }
    const parsed = parseYoutubeUrl(url, playlist);
    if (!parsed) {
        throw new DownloadError('This is not a YouTube video or playlist link', 400, 'invalid_url');
    }
    return { url: parsed.url, format, playlist: parsed.playlist };
}

/**
 * Queue a download.
 * @param {Function} [onFinish] - called once with the job when it ends (done, error or cancelled)
 * @param {{folder?: string}} [options] - folder: save into a folder of this name (a set); else a
 *   playlist goes into a folder named after it, and a video at the root
 */
function create(userId, body, onFinish, { folder } = {}) {
    const directory = downloadDirectory();
    if (!directory) {
        throw new DownloadError('Downloads are not configured (DOWNLOAD_DIR)', 503, 'downloads_not_configured');
    }
    const request = readRequest(body);

    const records = jobsByUser.get(userId) ?? [];
    if (records.filter(isUnfinished).length >= MAX_UNFINISHED) {
        throw new DownloadError('Too many downloads are waiting', 409, 'queue_full');
    }

    const record = {
        userId,
        directory,
        folder: folder === undefined ? null : (folderName(folder) ?? 'Untitled'),
        process: null,
        onFinish,
        job: {
            id: crypto.randomUUID(),
            ...request,
            status: 'queued',
            progress: 0,
            title: null,
            source: null,
            itemIndex: null,
            itemCount: null,
            files: [],
            error: null,
            createdAt: new Date().toISOString(),
            finishedAt: null
        }
    };
    records.push(record);
    jobsByUser.set(userId, records);
    queue.push(record);
    logger.info('[Downloads] Job added', { jobId: record.job.id, userId, url: request.url, format: request.format });

    pump();
    return view(record);
}

/** Keep the memory bounded: the oldest finished jobs of a user are forgotten */
function prune(userId) {
    const records = jobsByUser.get(userId);
    if (!records) return;
    let excess = records.filter((r) => !isUnfinished(r)).length - MAX_FINISHED;
    if (excess <= 0) return;
    jobsByUser.set(userId, records.filter((r) => isUnfinished(r) || excess-- <= 0));
}

function finish(record, status, error = null) {
    record.job.status = status;
    record.job.error = error;
    record.job.finishedAt = new Date().toISOString();
    if (status === 'done') record.job.progress = 100;
    prune(record.userId);
    const { onFinish } = record;
    record.onFinish = null;
    try {
        onFinish?.(view(record));
    } catch (error) {
        logger.error('[Downloads] A job follower failed', { jobId: record.job.id, error: error.stack });
    }
}

/** A job of the user, or null (unknown or forgotten) */
function job(userId, id) {
    const record = (jobsByUser.get(userId) ?? []).find((r) => r.job.id === id);
    return record ? view(record) : null;
}

/** Cancel an unfinished job, or remove a finished one from the list. Audio files are never deleted. */
function remove(userId, id) {
    const records = jobsByUser.get(userId) ?? [];
    const index = records.findIndex((r) => r.job.id === id);
    if (index === -1) throw new DownloadError('Download not found', 404, 'download_not_found');
    const record = records[index];

    if (!isUnfinished(record)) {
        records.splice(index, 1);
        return view(record);
    }

    const waiting = queue.indexOf(record);
    if (waiting !== -1) queue.splice(waiting, 1);
    record.process?.stop();
    finish(record, 'cancelled');
    logger.info('[Downloads] Job cancelled', { jobId: id, userId });
    return view(record);
}

async function exists(file) {
    try {
        await fs.promises.lstat(file);
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

/**
 * Never a copy: a file of the download folder is complete, even if the server is killed meanwhile.
 * @returns {Promise<boolean>} false when the destination already exists (it is left untouched)
 */
async function moveWithoutOverwrite(source, destination) {
    try {
        await fs.promises.link(source, destination); // atomic, never overwrites
    } catch (error) {
        if (error.code === 'EEXIST') return false;
        // hard links refused by the file system: rename would overwrite, so look first
        if (await exists(destination)) return false;
        await fs.promises.rename(source, destination);
        return true;
    }
    await fs.promises.unlink(source).catch(() => {}); // the staging folder is removed anyway
    return true;
}

// "<title> (2).m4a" and so on, for different videos with the same title
const MAX_SAME_NAME = 50;

// required when used: localFiles requires this module
const localFiles = () => require('./localFiles');

/** Same video as the file already there? Unknown (downloaded elsewhere, or tags edited): no */
async function sameVideo(file, videoId) {
    if (!videoId) return false;
    return (await localFiles().videoIdOf(file).catch(() => null)) === videoId;
}

/** The folder of a job's files, created if needed: null for the root of the download folder */
async function folderOf(record) {
    if (!record.folder && record.job.playlist) {
        record.folder = folderName(record.playlistTitle) ?? 'YouTube playlist';
    }
    if (!record.folder) return null;
    const folder = path.join(record.directory, record.folder);
    await fs.promises.mkdir(folder).catch((error) => {
        if (error.code !== 'EEXIST') throw error;
    });
    // a link would write somewhere else
    if (!(await fs.promises.lstat(folder)).isDirectory()) throw new Error(`Not a folder: ${record.folder}`);
    return record.folder;
}

/**
 * Move a file reported by yt-dlp into the download folder (or the job's folder), named after its
 * title only. The same video downloaded again keeps the file already there; another video with
 * the same title gets "<title> (2)". The video id is noted in the database (link to YouTube).
 */
async function save(record, staging, { filepath: reported, videoId }) {
    const source = path.resolve(staging, reported);
    // only an audio file of the job's own folder, whatever the output says
    if (path.dirname(source) !== staging || path.extname(source).toLowerCase() !== `.${record.job.format}`
        || !(await fs.promises.lstat(source)).isFile()) {
        throw new Error(`Unexpected file reported by yt-dlp: ${reported}`);
    }

    const folder = await folderOf(record);
    const extension = path.extname(source);
    const title = path.basename(source, extension);
    for (let n = 1; n <= MAX_SAME_NAME; n++) {
        const file = n === 1 ? `${title}${extension}` : `${title} (${n})${extension}`;
        const name = folder ? `${folder}/${file}` : file;
        const destination = path.join(record.directory, name);
        let kept = await moveWithoutOverwrite(source, destination);
        if (kept) {
            await localFiles().rememberDownload(destination, videoId).catch((error) => {
                logger.warn('[Downloads] Cannot note the video of a file', { file: name, error: error.message });
            });
        } else if (await sameVideo(destination, videoId)) {
            logger.info('[Downloads] File already there, kept as it is', { jobId: record.job.id, file: name });
            kept = true;
        }
        if (kept) {
            if (!record.job.files.includes(name)) record.job.files.push(name);
            return;
        }
    }
    throw new Error(`Too many files named after "${title}"`);
}

/** Progress of the whole job. The last 10% of an item are its conversion. */
function applyProgress(job, { percent, itemIndex, itemCount }) {
    if (job.playlist) {
        job.itemIndex = itemIndex;
        job.itemCount = itemCount;
    }
    if (percent === null) return;
    const count = (job.playlist && itemCount) || 1;
    const index = (job.playlist && itemIndex) || 1;
    advance(job, ((index - 1 + (percent / 100) * 0.9) / count) * 100);
}

// never goes back, and 100 only once the job is done
function advance(job, value) {
    job.progress = Math.max(job.progress, Math.min(99, Math.floor(value)));
}

/** Final status of a run that was not cancelled */
function conclude(record, result, { saved, notSaved, staging }) {
    const { job } = record;
    const failed = result.spawnError || result.timedOut || result.code !== 0 || notSaved > 0;
    if (failed) {
        logger.warn('[Downloads] yt-dlp reported a problem', {
            jobId: job.id,
            code: result.code,
            signal: result.signal,
            timedOut: result.timedOut,
            error: result.spawnError?.message,
            output: result.log
        });
    }

    if (result.spawnError) {
        return finish(record, 'error', result.spawnError.code === 'ENOENT'
            ? 'yt-dlp was not found. Install it or set YTDLP_PATH.'
            : 'yt-dlp could not be started. Check YTDLP_PATH.');
    }
    if (result.timedOut) return finish(record, 'error', 'yt-dlp stopped responding and was stopped');
    if (notSaved > 0 && saved === 0) {
        return finish(record, 'error', 'The audio could not be saved in the download folder');
    }

    const lastError = result.errors.length
        ? ytdlp.readableError(result.errors[result.errors.length - 1], [staging, record.directory])
        : null;

    if (saved > 0) {
        if (result.code === 0 && notSaved === 0) return finish(record, 'done');
        if (!job.playlist) return finish(record, 'done');
        const expected = job.itemCount ?? 0;
        const missing = expected > saved ? expected - saved : Math.max(result.errorCount, notSaved, 1);
        return finish(record, 'done', `${missing} video${missing > 1 ? 's' : ''} could not be downloaded`);
    }

    if (lastError) return finish(record, 'error', lastError);
    if (result.signal) return finish(record, 'error', 'yt-dlp was interrupted');
    if (result.code !== 0) return finish(record, 'error', `yt-dlp failed (exit code ${result.code})`);
    return finish(record, 'error', 'No audio was downloaded (live streams are not supported)');
}

async function runJob(record, staging) {
    const { job } = record;
    const counts = { saved: 0, notSaved: 0, staging };
    let moves = Promise.resolve();
    let result = null;

    try {
        await fs.promises.mkdir(staging, { recursive: true });
        if (job.status !== 'running') return;

        record.process = ytdlp.run({
            url: job.url,
            format: job.format,
            playlist: job.playlist,
            directory: staging,
            idleTimeoutMs: settings.idleTimeoutMs,
            killGraceMs: settings.killGraceMs,
            onTitle: (title) => {
                if (!record.playlistTitle) job.title = title;
            },
            // a playlist is shown, and saved, under its own title
            onPlaylist: (title) => {
                record.playlistTitle = title;
                job.title = title;
            },
            onSource: (source) => {
                job.source = source;
            },
            onProgress: (progress) => applyProgress(job, progress),
            onFile: (reported) => { // { filepath, videoId }
                if (job.status !== 'running') return;
                moves = moves.then(() => save(record, staging, reported)).then(
                    () => {
                        counts.saved++;
                        const count = (job.playlist && job.itemCount) || 1;
                        advance(job, (((job.playlist && job.itemIndex) || 1) / count) * 100);
                    },
                    (error) => {
                        counts.notSaved++;
                        logger.error('[Downloads] Cannot save a file', { jobId: job.id, error: error.message });
                    }
                );
            }
        });
        result = await record.process.done;
        await moves;
    } catch (error) {
        logger.error('[Downloads] Job failed', { jobId: job.id, error: error.stack });
    } finally {
        record.process = null;
        await removeStaging(staging);
    }

    if (job.status !== 'running') return; // cancelled
    if (!result) return finish(record, 'error', 'The download folder cannot be written to');
    conclude(record, result, counts);
    logger.info('[Downloads] Job finished', { jobId: job.id, status: job.status, files: job.files.length });
}

async function removeStaging(staging) {
    try {
        await fs.promises.rm(staging, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
        logger.warn('[Downloads] Cannot remove a temporary folder', { error: error.message });
    }
    await fs.promises.rmdir(path.dirname(staging)).catch(() => {}); // only when empty
}

/** Start the next waiting job, if none is running */
function pump() {
    if (current || stopping) return;
    const record = queue.shift();
    if (!record) return;

    record.job.status = 'running';
    const staging = path.join(record.directory, STAGING, record.job.id);
    current = { record, staging };
    current.finished = runJob(record, staging)
        .catch((error) => {
            logger.error('[Downloads] Job failed', { jobId: record.job.id, error: error.stack });
            if (record.job.status === 'running') finish(record, 'error', 'The download failed');
        })
        .finally(() => {
            current = null;
            pump();
        });
}

/** Stop everything (server shutdown): nothing started by a job must survive the server */
async function shutdown() {
    stopping = true;
    for (const record of queue.splice(0)) finish(record, 'cancelled');
    if (!current) return;

    const { record, staging, finished } = current;
    if (isUnfinished(record)) finish(record, 'cancelled');
    record.process?.stop();

    let timer;
    await Promise.race([
        finished,
        new Promise((resolve) => {
            timer = setTimeout(resolve, settings.shutdownGraceMs);
        })
    ]);
    clearTimeout(timer);
    if (current?.record === record) {
        record.process?.kill();
        fs.rmSync(staging, { recursive: true, force: true });
        try {
            fs.rmdirSync(path.dirname(staging)); // only when empty
        } catch {
            // other jobs' folders, or already gone
        }
    }
}

// last resort, when the process exits without shutdown()
process.on('exit', () => current?.record.process?.kill());

/** For the tests: stop everything and forget the jobs */
async function reset() {
    const running = current?.finished;
    await shutdown();
    await running;
    jobsByUser.clear();
    stopping = false;
}

module.exports = {
    DownloadError,
    fileNotFound,
    downloadDirectory,
    findFile,
    listFiles,
    list,
    job,
    create,
    remove,
    shutdown,
    reset,
    moveWithoutOverwrite,
    folderName,
    settings,
    MAX_UNFINISHED,
    MAX_FINISHED
};
