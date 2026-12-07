const db = require('../config/database');
const userModel = require('../models/userModel');
const soundcloudSources = require('../models/soundcloudSourceModel');
const { syncUserPlaylists } = require('./spotifySyncService');
const library = require('./soundcloudLibrary');
const follow = require('./setFollowService');
const setRefresh = require('./setRefreshService');
const logger = require('../utils/logger');

/**
 * Automatic sync (Sprint 16), inside the backend process: the SoundCloud content is in its memory,
 * and a "Refresh" click shares the running Spotify sync (syncInFlight) instead of starting another.
 *
 * Every SYNC_EVERY_MINUTES (off when empty), the users one after the other: Spotify, then
 * SoundCloud, then the sets that follow their sources. The next run is planned once this one is over.
 *  - Spotify access revoked or rejected: skipped until the user logs in again (the token changes)
 *  - SoundCloud error: not tried again before an hour
 * The report of the last run of each user is kept in memory. "Refresh now" (refreshUser) runs the
 * same sync for one user at once.
 */

const SPOTIFY = 'spotify';
const MIN_MINUTES = 5;
const SOUNDCLOUD_RETRY_MS = 60 * 60 * 1000;

let everyMs = null;
let timer = null;
let nextRunAt = null;
let running = null;
const userRuns = new Map(); // userId -> sync of this user in progress (timer or "Refresh now")
const reports = new Map(); // userId -> report of the last automatic run
const spotifyPaused = new Map(); // userId -> access token rejected (null: tokens deleted)
const soundcloudRetryAt = new Map(); // userId -> ms

/** SYNC_EVERY_MINUTES -> minutes, or null (off). Below MIN_MINUTES: MIN_MINUTES. */
function parseMinutes(value) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const minutes = Number(value);
    if (!Number.isFinite(minutes) || minutes <= 0) {
        logger.warn(`[AutoSync] SYNC_EVERY_MINUTES=${value} is not a number of minutes: automatic sync off`);
        return null;
    }
    if (minutes < MIN_MINUTES) {
        logger.warn(`[AutoSync] SYNC_EVERY_MINUTES=${value} is too often, ${MIN_MINUTES} is used`);
        return MIN_MINUTES;
    }
    return minutes;
}

/** Users with a Spotify account or SoundCloud links */
function userIds() {
    const spotify = db.prepare('SELECT user_id FROM oauth_tokens WHERE platform = ?').pluck().all(SPOTIFY);
    return [...new Set([...spotify, ...soundcloudSources.userIds()])].sort((a, b) => a - b);
}

/** Spotify access must be given again: revoked (tokens deleted) or rejected, and not renewed since */
function needsReconnect(userId) {
    if (!spotifyPaused.has(userId)) return false;
    const tokens = userModel.getTokens(userId, SPOTIFY);
    return !tokens || tokens.accessToken === spotifyPaused.get(userId);
}

async function syncSpotify(userId) {
    const tokens = userModel.getTokens(userId, SPOTIFY);
    if (needsReconnect(userId)) return { status: 'reconnect' };
    if (!tokens) return null;
    try {
        const stats = await syncUserPlaylists(userId);
        spotifyPaused.delete(userId);
        return { status: 'ok', playlists: stats.playlists, changed: stats.tracksFetched, removed: stats.removed };
    } catch (error) {
        if (error.status === 401) {
            spotifyPaused.set(userId, userModel.getTokens(userId, SPOTIFY)?.accessToken ?? null);
            logger.warn(`[AutoSync] Spotify of user ${userId} needs to be reconnected: ${error.message}`);
            return { status: 'reconnect' };
        }
        logger.warn(`[AutoSync] Spotify of user ${userId} failed: ${error.message}`);
        return { status: 'error', error: error.message };
    }
}

async function syncSoundcloud(userId, now, manual) {
    if (!soundcloudSources.list(userId).length) return null;
    const retryAt = soundcloudRetryAt.get(userId);
    if (!manual && retryAt && now < retryAt) return { status: 'waiting', retryAt: new Date(retryAt).toISOString() };
    try {
        await library.reload(userId);
        const loaded = await library.whenLoaded(userId);
        if (loaded?.error) throw new Error(loaded.error);
        soundcloudRetryAt.delete(userId);
        return { status: 'ok', playlists: loaded?.playlists ?? 0, failed: loaded?.failed ?? 0 };
    } catch (error) {
        const next = Date.now() + SOUNDCLOUD_RETRY_MS;
        soundcloudRetryAt.set(userId, next);
        logger.warn(`[AutoSync] SoundCloud of user ${userId} failed, next try after an hour: ${error.message}`);
        return { status: 'error', error: error.message, retryAt: new Date(next).toISOString() };
    }
}

async function syncUserNow(userId, manual) {
    const startedAt = new Date();
    const spotify = await syncSpotify(userId);
    const soundcloud = await syncSoundcloud(userId, startedAt.getTime(), manual);
    const sets = follow.updateUser(userId);
    const downloads = setRefresh.queueFollowed(userId).status; // YouTube, in the background
    const report = {
        at: startedAt.toISOString(),
        manual,
        durationMs: Date.now() - startedAt.getTime(),
        spotify,
        soundcloud,
        sets,
        downloads
    };
    reports.set(userId, report);
    logger.info(`[AutoSync] User ${userId}: ${JSON.stringify({
        spotify: spotify?.status ?? 'none',
        soundcloud: soundcloud?.status ?? 'none',
        setsUpdated: sets.updated,
        tracksAdded: sets.added,
        unreadableSources: sets.unreadable.length
    })}`);
    return report;
}

/** Sync one user; a sync of this user already going is shared (timer and "Refresh now") */
function syncUser(userId, { manual = false } = {}) {
    if (!userRuns.has(userId)) {
        userRuns.set(userId, syncUserNow(userId, manual).finally(() => userRuns.delete(userId)));
    }
    return userRuns.get(userId);
}

/**
 * "Refresh now": sync this user at once, without waiting for the timer (whose next run does not
 * move). A SoundCloud error waiting before its next try is tried again.
 * @returns {Promise<object>} the report
 */
function refreshUser(userId) {
    return syncUser(userId, { manual: true });
}

/** One run over every user, one after the other. A run already going is shared. */
function runOnce() {
    running ??= (async () => {
        for (const userId of userIds()) {
            try {
                await syncUser(userId);
            } catch (error) {
                logger.error(`[AutoSync] User ${userId} not synced: ${error.message}`);
            }
        }
    })().finally(() => {
        running = null;
    });
    return running;
}

function schedule() {
    if (everyMs === null) return;
    nextRunAt = Date.now() + everyMs;
    timer = setTimeout(() => {
        timer = null;
        runOnce().finally(schedule);
    }, everyMs);
    timer.unref?.();
}

/**
 * Start the timer (the first run after one interval: at startup SoundCloud is read anyway).
 * @param {string|number|undefined} minutes - SYNC_EVERY_MINUTES
 * @returns {boolean} false: automatic sync off
 */
function start(minutes = process.env.SYNC_EVERY_MINUTES) {
    stop();
    const parsed = parseMinutes(minutes);
    if (parsed === null) {
        logger.info('[AutoSync] Off (SYNC_EVERY_MINUTES is empty)');
        return false;
    }
    everyMs = parsed * 60 * 1000;
    schedule();
    logger.info(`[AutoSync] Every ${parsed} min`);
    return true;
}

function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    everyMs = null;
    nextRunAt = null;
}

/** What the user sees: is it on, when is the next run, the last report */
function status(userId) {
    return {
        enabled: everyMs !== null,
        everyMinutes: everyMs === null ? null : everyMs / 60000,
        nextRunAt: nextRunAt === null ? null : new Date(nextRunAt).toISOString(),
        running: userRuns.has(userId),
        spotifyReconnect: needsReconnect(userId),
        last: reports.get(userId) ?? null
    };
}

/** Forget everything (used by the tests) */
function reset() {
    stop();
    reports.clear();
    spotifyPaused.clear();
    soundcloudRetryAt.clear();
    userRuns.clear();
}

module.exports = { start, stop, runOnce, refreshUser, status, reset, parseMinutes };
