const model = require('../models/metaPlaylistModel');
const playlistModel = require('../models/playlistModel');
const userModel = require('../models/userModel');
const metaPlaylists = require('./metaPlaylistService');
const youtubeRuns = require('./youtubeRunService');
const notFound = require('./youtubeNotFound');
const downloads = require('./downloadService');
const library = require('./soundcloudLibrary');
const follow = require('./setFollowService');
const { syncPlaylistTracks } = require('./spotifySyncService');
const logger = require('../utils/logger');

/**
 * After a refresh of the Spotify or SoundCloud playlists (click or timer), the sets that follow their
 * sources download from YouTube the tracks they do not have yet. "Refresh" on the page of a set does
 * the same for that set alone (refreshSet).
 *
 * Each user has a queue of sets: one "Download from YouTube" run at a time (youtubeRunService allows
 * one per user), the next set once the run before is over; a run started by hand is waited for.
 * The tracks YouTube had no matching video for (youtubeNotFound, in the database) are never searched
 * again by a refresh, only by "Download from YouTube"; with nothing else to download, no run starts.
 * The format is the one of the set's last run (m4a otherwise). The queues are in memory.
 */

const SOUNDCLOUD = 'soundcloud';
const LOCAL = 'local';
const MAX_TRIES = 5; // a run started meanwhile, or SoundCloud still loading

const queues = new Map(); // userId -> { pending: number[], current: number|null, worker: Promise|null }
let stopping = false;

/** Spotify and SoundCloud tracks of the set with no downloaded file, not already searched in vain? */
async function needsDownload(userId, setId) {
    let detail = await metaPlaylists.detail(userId, setId);
    if (detail.soundcloudLoading) {
        await library.whenLoaded(userId);
        detail = await metaPlaylists.detail(userId, setId);
    }
    const skipped = new Set((youtubeRuns.get(userId, setId)?.items ?? [])
        .filter((i) => i.status === 'skipped')
        .map((i) => `${i.platform}:${i.id}`));
    const missing = detail.tracks.filter((t) => t.platform !== LOCAL && t.available !== false && !t.download?.available);
    const known = notFound.among(missing);
    return missing.some((t) => !skipped.has(`${t.platform}:${t.id}`) && !known.has(`${t.platform}:${t.id}`));
}

async function downloadSet(userId, setId) {
    if (!model.find(userId, setId) || !(await needsDownload(userId, setId))) return;
    const format = youtubeRuns.get(userId, setId)?.format ?? 'm4a';
    for (let tries = 0; tries < MAX_TRIES && !stopping; tries++) {
        await youtubeRuns.whenIdle(userId);
        if (stopping) return;
        try {
            await youtubeRuns.start(userId, setId, { format }, { skipNotFound: true });
            await youtubeRuns.whenDone(userId, setId);
            return;
        } catch (error) {
            if (error.code === 'soundcloud_loading') await library.whenLoaded(userId);
            else if (error.code !== 'youtube_run_active') throw error;
        }
    }
}

async function work(userId, queue) {
    while (queue.pending.length && !stopping) {
        queue.current = queue.pending.shift();
        try {
            await downloadSet(userId, queue.current);
        } catch (error) {
            logger.warn(`[Refresh] Set ${queue.current} not downloaded: ${error.message}`);
        }
        queue.current = null;
    }
}

/**
 * Queue the YouTube download of these sets (a set already waiting is not added twice).
 * @returns {{status: 'off'|'queued', sets: number}} off: no download folder (DOWNLOAD_DIR)
 */
function queueDownloads(userId, setIds) {
    if (!downloads.downloadDirectory() || stopping) return { status: 'off', sets: 0 };
    if (!setIds.length) return { status: 'queued', sets: 0 };
    const queue = queues.get(userId) ?? { pending: [], current: null, worker: null };
    queues.set(userId, queue);
    for (const id of setIds.map(Number)) if (!queue.pending.includes(id)) queue.pending.push(id);
    startWorker(userId, queue);
    return { status: 'queued', sets: setIds.length };
}

function startWorker(userId, queue) {
    queue.worker ??= work(userId, queue).finally(() => {
        queue.worker = null;
        // a set queued between the end of the loop and here
        if (queue.pending.length && !stopping) startWorker(userId, queue);
        else queues.delete(userId);
    });
}

/** The followed sets of the user, queued (after a sync) */
function queueFollowed(userId) {
    return queueDownloads(userId, model.listFollowed(userId));
}

/** Is the set waiting in the queue, or being downloaded by it? */
function isQueued(userId, setId) {
    const queue = queues.get(userId);
    return Boolean(queue && (queue.current === Number(setId) || queue.pending.includes(Number(setId))));
}

/** Read again one source playlist of a set, from its platform. @returns {string|null} why it failed */
async function readSource(userId, { platform, id }) {
    try {
        if (platform === SOUNDCLOUD) {
            await library.tracks(userId, id, true);
            return null;
        }
        if (!userModel.getTokens(userId, platform)) return 'Spotify is not connected';
        const row = playlistModel.findRow(userId, platform, id);
        if (!row) return 'Not in your library any more';
        await syncPlaylistTracks(userId, row);
        return null;
    } catch (error) {
        return error.message;
    }
}

/**
 * "Refresh" of one set: its source playlists are read again, the set takes their new tracks (only
 * if it follows them), then its tracks with no file are downloaded from YouTube in the background.
 * @returns {Promise<{playlist, added: number, marked: number, failed: Array<{platform, id, error}>,
 *                    download: 'off'|'queued'}>}
 */
async function refreshSet(userId, setId) {
    metaPlaylists.get(userId, setId); // 404 if it is not the user's
    const failed = [];
    for (const source of model.listSources(Number(setId))) {
        const error = await readSource(userId, source);
        if (error) failed.push({ platform: source.platform, id: source.id, error });
    }
    const playlist = metaPlaylists.get(userId, setId); // it may have been deleted meanwhile
    const { added, marked } = playlist.followSources ? follow.updateSet(userId, Number(playlist.id)) : { added: 0, marked: 0 };
    const { status: download } = queueDownloads(userId, [playlist.id]);
    return { playlist: metaPlaylists.get(userId, setId), added, marked, failed, download };
}

/** Server shutdown: no new run is started */
function shutdown() {
    stopping = true;
    for (const queue of queues.values()) queue.pending.length = 0;
}

/** For the tests: wait for every queue */
async function idle() {
    await Promise.all([...queues.values()].map((q) => q.worker));
}

function reset() {
    shutdown();
    queues.clear();
    stopping = false;
}

module.exports = { queueDownloads, queueFollowed, refreshSet, isQueued, shutdown, idle, reset };
