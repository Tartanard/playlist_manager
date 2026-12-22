const metaPlaylists = require('./metaPlaylistService');
const downloads = require('./downloadService');
const localFiles = require('./localFiles');
const ytdlp = require('./ytdlp');
const notFound = require('./youtubeNotFound');
const { choose, queryFor } = require('./youtubeMatch');
const logger = require('../utils/logger');

/**
 * "Download from YouTube" for a whole set: each Spotify or SoundCloud track is searched on YouTube,
 * the matching video (see youtubeMatch) is downloaded through the download queue, and the file is
 * linked to the track. One track at a time, one run at a time per user. Runs are kept IN MEMORY
 * (the links are in the database); the last run of each set stays visible until the server stops.
 *
 * item.status: waiting | searching | downloading | done | already (linked file still there)
 *              | skipped (no matching video) | failed | cancelled
 */

const FORMATS = ['m4a', 'mp3'];
const MAX_KEPT_RUNS = 10; // per user
const settings = { searchTimeoutMs: 60000, searchResults: 5 };

class YoutubeRunError extends Error {
    constructor(message, status, code) {
        super(message);
        this.name = 'YoutubeRunError';
        this.status = status;
        this.code = code;
    }
}

const runsByUser = new Map(); // userId -> Map(setId -> record), oldest first
let stopping = false;

const video = (r) => r && {
    id: r.id, title: r.title, channel: r.channel, durationSec: r.durationSec, url: localFiles.youtubeUrl(r.id)
};

function view(record) {
    const { run } = record;
    const count = (status) => run.items.filter((i) => i.status === status).length;
    return {
        ...run,
        counts: {
            total: run.items.length,
            done: count('done'),
            already: count('already'),
            skipped: count('skipped'),
            failed: count('failed'),
            waiting: count('waiting')
        },
        items: run.items.map((item) => {
            const { jobId, ...shown } = item;
            if (item.status !== 'downloading') return shown;
            return { ...shown, progress: downloads.job(record.userId, jobId)?.progress ?? 0 };
        })
    };
}

const isRunning = (record) => record.run.status === 'running';

/** The last run of the set for this user, or null */
function get(userId, setId) {
    const record = runsByUser.get(userId)?.get(String(setId));
    return record ? view(record) : null;
}

function keep(userId, record) {
    const runs = runsByUser.get(userId) ?? new Map();
    runs.delete(record.run.setId); // re-inserted last
    runs.set(record.run.setId, record);
    for (const [setId, old] of runs) {
        if (runs.size <= MAX_KEPT_RUNS) break;
        if (!isRunning(old)) runs.delete(setId);
    }
    runsByUser.set(userId, runs);
}

/**
 * body: { format?: 'm4a'|'mp3' }
 * skipNotFound (a refresh): the tracks YouTube had nothing for are skipped at once, not searched again
 */
async function start(userId, setId, body = {}, { skipNotFound = false } = {}) {
    const format = body?.format ?? 'm4a';
    if (!FORMATS.includes(format)) {
        throw new YoutubeRunError(`format must be one of: ${FORMATS.join(', ')}`, 400, 'invalid_body');
    }
    if (!downloads.downloadDirectory()) {
        throw new YoutubeRunError('Downloads are not configured (DOWNLOAD_DIR)', 503, 'downloads_not_configured');
    }
    const busy = () => [...(runsByUser.get(userId)?.values() ?? [])].find(isRunning);
    if (busy()) {
        throw new YoutubeRunError('A YouTube download of a set is already running. Wait for it or cancel it.',
            409, 'youtube_run_active');
    }

    const { playlist, tracks, soundcloudLoading } = await metaPlaylists.detail(userId, setId);
    if (soundcloudLoading) {
        throw new YoutubeRunError('SoundCloud is still loading. Please try again in a moment.', 409, 'soundcloud_loading');
    }
    if (busy()) { // started meanwhile
        throw new YoutubeRunError('A YouTube download of a set is already running.', 409, 'youtube_run_active');
    }

    const wanted = tracks.filter((t) => t.platform !== localFiles.PLATFORM);
    const known = skipNotFound ? notFound.among(wanted) : new Map();
    const items = wanted.map((t) => {
        const already = t.download?.available;
        const missing = already ? undefined : known.get(`${t.platform}:${t.id}`);
        return {
            platform: t.platform,
            id: t.id,
            title: t.title,
            artist: t.artist,
            durationMs: t.durationMs,
            status: already ? 'already' : missing ? 'skipped' : 'waiting',
            video: already && t.download.youtubeUrl ? { url: t.download.youtubeUrl } : null,
            closest: missing?.closest ?? null,
            fileName: already ? t.download.fileName : null,
            reason: missing?.reason ?? null,
            jobId: null
        };
    });
    let finished;
    const record = {
        userId,
        finished: new Promise((resolve) => { finished = resolve; }), // resolved by end()
        cancelled: false,
        current: null, // { search } or { jobId }
        run: {
            setId: playlist.id,
            setName: playlist.name,
            format,
            status: 'running',
            error: null,
            items,
            startedAt: new Date().toISOString(),
            finishedAt: null
        }
    };
    record.resolveFinished = finished;
    keep(userId, record);
    logger.info('[YouTube] Run started', { userId, setId: playlist.id, tracks: items.length });

    work(record).catch((error) => {
        logger.error('[YouTube] Run failed', { setId: playlist.id, error: error.stack });
        end(record, 'done', 'The run stopped on an unexpected error');
    });
    return view(record);
}

function end(record, status, error = null) {
    if (!isRunning(record)) return;
    record.run.status = status;
    record.run.error = error;
    record.run.finishedAt = new Date().toISOString();
    record.current = null;
    record.resolveFinished();
    logger.info('[YouTube] Run finished', { setId: record.run.setId, status, error });
}

/** The download of one video, through the queue; resolves with the finished job */
function download(record, item) {
    return new Promise((resolve, reject) => {
        try {
            // into a folder named after the set
            const job = downloads.create(record.userId, { url: item.video.url, format: record.run.format }, resolve,
                { folder: record.run.setName });
            item.jobId = job.id;
            record.current = { jobId: job.id };
        } catch (error) {
            reject(error);
        }
    });
}

async function work(record) {
    for (const item of record.run.items) {
        if (record.cancelled || stopping) break;
        if (item.status !== 'waiting') continue;
        const fatal = await processItem(record, item);
        if (fatal) return end(record, 'done', fatal);
    }
    end(record, record.cancelled || stopping ? 'cancelled' : 'done');
}

const isFatal = (message) => /YTDLP_PATH|DOWNLOAD_DIR/.test(message);

/** @returns {Promise<string|null>} a message when nothing more can work (yt-dlp missing...) */
async function processItem(record, item) {
    if (!item.title) {
        item.status = 'skipped';
        item.reason = 'The details of this track cannot be read';
        return null;
    }

    item.status = 'searching';
    const search = ytdlp.search(queryFor(item), { count: settings.searchResults, timeoutMs: settings.searchTimeoutMs });
    record.current = { search };
    let results;
    try {
        results = await search.done;
    } catch (error) {
        if (record.cancelled) return null;
        item.status = 'failed';
        item.reason = error.message;
        return isFatal(error.message) ? error.message : null;
    }
    if (record.cancelled) {
        item.status = 'cancelled';
        return null;
    }

    const { match, closest, reason } = choose(item, results);
    if (!match) {
        item.status = 'skipped';
        item.reason = reason;
        item.closest = video(closest);
        notFound.remember(item, reason, item.closest);
        return null;
    }
    notFound.forget(item);
    item.video = video(match);
    item.status = 'downloading';

    let job;
    try {
        job = await download(record, item);
    } catch (error) {
        item.status = 'failed';
        item.reason = error.message;
        return error.code === 'downloads_not_configured' ? error.message : null;
    }
    item.jobId = null;
    if (job.status === 'cancelled') {
        item.status = 'cancelled';
        return null;
    }
    if (job.status !== 'done' || !job.files.length) {
        item.status = 'failed';
        item.reason = job.error ?? 'The download failed';
        return isFatal(item.reason) ? item.reason : null;
    }

    try {
        const { id: hash } = await localFiles.identify(job.files[0]);
        localFiles.link(item, hash, match.id);
        item.status = 'done';
        item.fileName = job.files[0];
    } catch {
        item.status = 'failed';
        item.reason = 'The downloaded file is no longer in the folder';
    }
    return null;
}

/** Resolves when the user has no run going (any set) */
async function whenIdle(userId) {
    for (;;) {
        const record = [...(runsByUser.get(userId)?.values() ?? [])].find(isRunning);
        if (!record) return;
        await record.finished;
    }
}

/** Resolves when the last run of the set is over (at once when there is none) */
async function whenDone(userId, setId) {
    await runsByUser.get(userId)?.get(String(setId))?.finished;
}

/** Stop the running run of the set; the track being downloaded is cancelled, its file is not removed */
function cancel(userId, setId) {
    const record = runsByUser.get(userId)?.get(String(setId));
    if (!record) throw new YoutubeRunError('No YouTube download for this set', 404, 'youtube_run_not_found');
    if (isRunning(record)) stopRecord(record);
    return view(record);
}

function stopRecord(record) {
    record.cancelled = true;
    const { current } = record;
    current?.search?.stop();
    if (current?.jobId) {
        try {
            downloads.remove(record.userId, current.jobId);
        } catch {
            // already finished
        }
    }
    for (const item of record.run.items) {
        if (item.status === 'searching' || item.status === 'downloading') item.status = 'cancelled';
    }
    end(record, 'cancelled');
}

/** Server shutdown: before the downloads are stopped, so that no run queues a new one */
function shutdown() {
    stopping = true;
    for (const runs of runsByUser.values()) {
        for (const record of runs.values()) if (isRunning(record)) stopRecord(record);
    }
}

/** For the tests */
function reset() {
    shutdown();
    runsByUser.clear();
    stopping = false;
}

module.exports = { start, get, cancel, whenIdle, whenDone, shutdown, reset, settings, YoutubeRunError };
