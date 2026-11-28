const express = require('express');
const router = express.Router();

const internalAuth = require('../middleware/internalAuth');
const metaPlaylists = require('../services/metaPlaylistService');

/**
 * Meta-playlists (tracks from several platforms), called by the Next.js server (BFF).
 * A track is designated by { platform: 'spotify'|'soundcloud', id: <id on the platform> }.
 */
router.use(internalAuth);

/** GET /api/meta-playlists -> { playlists } */
router.get('/', (req, res) => {
    res.json({ playlists: metaPlaylists.list(req.user.id) });
});

/** POST /api/meta-playlists  { name, description?, tracks? } -> 201 { playlist } */
router.post('/', async (req, res) => {
    res.status(201).json({ playlist: await metaPlaylists.create(req.user.id, req.body) });
});

/** GET /api/meta-playlists/:id -> { playlist, tracks, soundcloudLoading } */
router.get('/:id', async (req, res) => {
    res.json(await metaPlaylists.detail(req.user.id, req.params.id));
});

/** POST /api/meta-playlists/:id/tracks  { tracks } -> { playlist, added, duplicates } */
router.post('/:id/tracks', async (req, res) => {
    res.json(await metaPlaylists.addTracks(req.user.id, req.params.id, req.body));
});

module.exports = router;
