const spotifyService = require('./spotifyService');
const playlistModel = require('../models/playlistModel');
const logger = require('../utils/logger');

const { PLATFORM } = spotifyService;

// userId -> Promise: two "Refresh" clicks share the same sync
const syncInFlight = new Map();

/**
 * Fetch and store the tracks of one cached playlist.
 * @param {object} row - raw playlists row
 * @param {string|null} snapshotId - Spotify snapshot of the playlist we are syncing
 */
async function syncPlaylistTracks(userId, row, snapshotId = row.snapshot_id) {
    const content = await spotifyService.getPlaylistItems(userId, row.external_id);
    playlistModel.replacePlaylistTracks(row.id, PLATFORM, { ...content, snapshotId });
    return content;
}

/**
 * Full Spotify sync for a user:
 *  1. list every playlist (paginated) and update the cache (removed playlists are deleted)
 *  2. fetch the tracks of the playlists the user owns or collaborates on, only when the
 *     Spotify snapshot_id changed since the last sync (saves API calls / rate limit)
 *  3. playlists followed but not owned are marked "content not accessible" without calling
 *     Spotify (Development Mode returns 403 for them); a 403 on an owned one is handled too
 *  4. tracks no longer referenced by any playlist are deleted
 *
 * Concurrent calls for the same user share the same promise.
 */
function syncUserPlaylists(userId) {
    if (syncInFlight.has(userId)) return syncInFlight.get(userId);

    const promise = (async () => {
        const started = Date.now();
        const [spotifyUserId, playlists] = await Promise.all([
            spotifyService.getCurrentUserId(userId),
            spotifyService.getUserPlaylists(userId)
        ]);

        // A playlist may appear twice in /me/playlists in rare cases: keep the first one
        const unique = [...new Map(playlists.map((p) => [p.externalId, p])).values()].map((p) => ({
            ...p,
            isOwner: p.ownerId === spotifyUserId
        }));

        const { removed } = playlistModel.syncPlaylists(userId, PLATFORM, unique);

        const stats = { playlists: unique.length, removed, tracksFetched: 0, unchanged: 0, notAccessible: 0 };
        const byId = new Map(playlistModel.listRows(userId, PLATFORM).map((r) => [r.external_id, r]));

        // Sequential on purpose: gentler with Spotify rate limits than parallel requests
        for (const p of unique) {
            const row = byId.get(p.externalId);
            if (!row) continue;

            if (!p.isOwner && !p.collaborative) {
                if (row.items_accessible !== 0) {
                    playlistModel.replacePlaylistTracks(row.id, PLATFORM, { accessible: false });
                }
                stats.notAccessible += 1;
                continue;
            }

            const upToDate =
                row.tracks_synced_at && row.items_accessible === 1 && p.snapshotId && row.snapshot_id === p.snapshotId;
            if (upToDate) {
                stats.unchanged += 1;
                continue;
            }

            const content = await syncPlaylistTracks(userId, row, p.snapshotId);
            if (content.accessible) stats.tracksFetched += 1;
            else stats.notAccessible += 1;
        }

        stats.orphanTracksDeleted = playlistModel.deleteOrphanTracks(PLATFORM);
        stats.durationMs = Date.now() - started;
        logger.info(`[Sync] Spotify user ${userId}: ${JSON.stringify(stats)}`);
        return stats;
    })().finally(() => syncInFlight.delete(userId));

    syncInFlight.set(userId, promise);
    return promise;
}

module.exports = { syncUserPlaylists, syncPlaylistTracks };
