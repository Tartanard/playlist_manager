const express = require('express');
const router = express.Router();

const internalAuth = require('../middleware/internalAuth');
const playlistModel = require('../models/playlistModel');
const userModel = require('../models/userModel');
const spotifyService = require('../services/spotifyService');
const { syncUserPlaylists, syncPlaylistTracks } = require('../services/spotifySyncService');

const { PLATFORM, SpotifyError } = spotifyService;

/**
 * Playlist routes, called by the Next.js server (BFF) with the shared secret + x-user-id.
 * Data is served from the DB cache; Spotify is only called on the first load or on ?refresh=true.
 */
router.use(internalAuth);

const wantsRefresh = (req) => req.query.refresh === 'true' || req.query.refresh === '1';

function assertConnected(userId) {
    if (!userModel.getTokens(userId, PLATFORM)) {
        throw new SpotifyError('Spotify account not connected', 401, 'not_connected');
    }
}

const MAX_QUERY_LENGTH = 100;

/**
 * GET /api/playlists/search?q=
 * Searches the DB cache only (never calls Spotify): playlist names, track titles and artists.
 * -> { query, playlists, tracks, totalTracks }
 */
router.get('/search', (req, res, next) => {
    try {
        const { q } = req.query;
        if (typeof q !== 'string' || !q.trim() || q.length > MAX_QUERY_LENGTH) {
            return res.status(400).json({
                error: `q is required (at most ${MAX_QUERY_LENGTH} characters)`,
                code: 'invalid_query'
            });
        }

        const query = q.trim();
        res.json({ query, ...playlistModel.search(req.user.id, query) });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/playlists/spotify[?refresh=true]
 * -> { playlists, lastSyncedAt, synced, stats? }
 */
router.get('/spotify', async (req, res, next) => {
    try {
        const userId = req.user.id;
        assertConnected(userId);

        let stats = null;
        if (wantsRefresh(req) || !playlistModel.getLastSync(userId, PLATFORM)) {
            stats = await syncUserPlaylists(userId);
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

module.exports = router;
