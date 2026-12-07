const express = require('express');
const router = express.Router();

const internalAuth = require('../middleware/internalAuth');
const { apiLimiter, soundcloudAddLimiter } = require('../middleware/rateLimit');
const playlistModel = require('../models/playlistModel');
const userModel = require('../models/userModel');
const spotifyService = require('../services/spotifyService');
const { syncUserPlaylists, syncPlaylistTracks } = require('../services/spotifySyncService');
const soundcloudService = require('../services/soundcloudService');
const library = require('../services/soundcloudLibrary');
const follow = require('../services/setFollowService');
const setRefresh = require('../services/setRefreshService');
const { fold } = require('../utils/text');

const { PLATFORM, SpotifyError } = spotifyService;
const { SoundCloudError } = soundcloudService;
const SOUNDCLOUD = 'soundcloud';
const PLATFORMS = ['spotify', 'youtube', SOUNDCLOUD];

/**
 * Playlist routes, called by the Next.js server (BFF) with the shared secret + x-user-id.
 * Data is served from the DB cache; Spotify is only called on the first load or on ?refresh=true.
 */
router.use(internalAuth, apiLimiter);

const wantsRefresh = (req) => req.query.refresh === 'true' || req.query.refresh === '1';

function assertConnected(userId) {
    if (!userModel.getTokens(userId, PLATFORM)) {
        throw new SpotifyError('Spotify account not connected', 401, 'not_connected');
    }
}

const MAX_QUERY_LENGTH = 100;

/**
 * GET /api/playlists/search?q=[&platform=]
 * Searches the DB cache and the SoundCloud memory (never calls a platform):
 * playlist names, track titles and artists.
 * -> { query, playlists, tracks, totalTracks }
 */
router.get('/search', (req, res, next) => {
    try {
        const { q, platform } = req.query;
        if (platform !== undefined && !PLATFORMS.includes(platform)) {
            return res.status(400).json({ error: 'Unknown platform', code: 'invalid_query' });
        }
        if (typeof q !== 'string' || !q.trim() || q.length > MAX_QUERY_LENGTH) {
            return res.status(400).json({
                error: `q is required (at most ${MAX_QUERY_LENGTH} characters)`,
                code: 'invalid_query'
            });
        }

        const query = q.trim();
        const stored = playlistModel.search(req.user.id, query, platform);
        const memory = !platform || platform === SOUNDCLOUD
            ? library.search(req.user.id, playlistModel.searchTerms(query))
            : { playlists: [], tracks: [] };

        const byFolded = (key) => (a, b) => (fold(a[key]) < fold(b[key]) ? -1 : fold(a[key]) > fold(b[key]) ? 1 : 0);
        res.json({
            query,
            playlists: [...stored.playlists, ...memory.playlists].sort(byFolded('name')),
            tracks: [...stored.tracks, ...memory.tracks].sort(byFolded('title'))
                .slice(0, playlistModel.MAX_TRACK_RESULTS),
            totalTracks: stored.totalTracks + memory.tracks.length
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/playlists/spotify[?refresh=true]
 * After a sync, the sets that follow their sources are updated (stats.sets), then their tracks with
 * no file are downloaded from YouTube in the background (stats.downloads: 'off' with no DOWNLOAD_DIR).
 * -> { playlists, lastSyncedAt, synced, stats? }
 */
router.get('/spotify', async (req, res, next) => {
    try {
        const userId = req.user.id;
        assertConnected(userId);

        let stats = null;
        if (wantsRefresh(req) || !playlistModel.getLastSync(userId, PLATFORM)) {
            stats = { ...(await syncUserPlaylists(userId)), sets: follow.updateUser(userId) };
            stats.downloads = setRefresh.queueFollowed(userId).status;
        }

        res.json({
            playlists: playlistModel.listPlaylists(userId, PLATFORM),
            lastSyncedAt: playlistModel.getLastSync(userId, PLATFORM),
            synced: Boolean(stats),
            ...(stats && { stats })
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/playlists/spotify/:id/tracks[?refresh=true]   (:id = Spotify playlist id)
 * Only playlists in the user's own cache can be read: another user's id answers 404.
 * -> { playlist, tracks }
 */
router.get('/spotify/:id/tracks', async (req, res, next) => {
    try {
        const userId = req.user.id;
        assertConnected(userId);

        let row = playlistModel.findRow(userId, PLATFORM, req.params.id);
        if (!row) {
            return res.status(404).json({ error: 'Playlist not found', code: 'playlist_not_found' });
        }

        // Fetch now if asked, or if the content was never fetched (unknown accessibility)
        if (wantsRefresh(req) || row.items_accessible === null) {
            await syncPlaylistTracks(userId, row);
            row = playlistModel.findRow(userId, PLATFORM, req.params.id);
        }

        res.json({
            playlist: playlistModel.formatPlaylist(row),
            tracks: playlistModel.getPlaylistTracks(row.id)
        });
    } catch (error) {
        next(error);
    }
});

/* SoundCloud: no account. The user gives links; the content is read from SoundCloud into memory. */

/**
 * GET /api/playlists/soundcloud[?refresh=true] -> { profile, playlists, loading, lastSyncedAt, error }
 * A refresh reads the tracks in the background, then updates the sets that follow their sources and
 * downloads their tracks with no file from YouTube.
 */
router.get('/soundcloud', async (req, res, next) => {
    try {
        const refresh = wantsRefresh(req);
        const result = await library.list(req.user.id, refresh);
        if (refresh) {
            const userId = req.user.id;
            follow.afterSoundcloudLoad(userId).then(() => setRefresh.queueFollowed(userId));
        }
        res.json(result);
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/playlists/soundcloud  { url }   (a profile link, or a playlist link)
 * -> 201 { kind, playlist? }
 */
router.post('/soundcloud', soundcloudAddLimiter, async (req, res, next) => {
    try {
        const { kind, url } = await soundcloudService.normalizeUrl(req.body?.url);
        if (kind === 'profile') {
            await library.setProfile(req.user.id, url);
            return res.status(201).json({ kind });
        }
        res.status(201).json({ kind, playlist: await library.addPlaylist(req.user.id, url) });
    } catch (error) {
        next(error);
    }
});

/** DELETE /api/playlists/soundcloud/profile -> { success }   (forget the profile link) */
router.delete('/soundcloud/profile', async (req, res, next) => {
    try {
        await library.removeProfile(req.user.id);
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

/** GET /api/playlists/soundcloud/:id/tracks[?refresh=true] -> { playlist, tracks } */
router.get('/soundcloud/:id/tracks', async (req, res, next) => {
    try {
        res.json(await library.tracks(req.user.id, req.params.id, wantsRefresh(req)));
    } catch (error) {
        next(error);
    }
});

/** DELETE /api/playlists/soundcloud/:id -> { success }   (only a playlist added by its link) */
router.delete('/soundcloud/:id', (req, res, next) => {
    try {
        library.removePlaylist(req.user.id, req.params.id);
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
