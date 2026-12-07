const express = require('express');
const router = express.Router();

const internalAuth = require('../middleware/internalAuth');
const { apiLimiter } = require('../middleware/rateLimit');
const metaPlaylists = require('../services/metaPlaylistService');
const youtubeRuns = require('../services/youtubeRunService');

/**
 * Meta-playlists (tracks from several platforms), called by the Next.js server (BFF).
 * A track, or a source playlist, is designated by { platform: 'spotify'|'soundcloud', id: <id on the platform> }.
 * A track can also be an audio file of the download folder: { platform: 'local', id: <SHA-256 of its content> },
 * added by its name: { platform: 'local', file: <name> }.
 */
router.use(internalAuth, apiLimiter);

/** GET /api/meta-playlists -> { playlists } */
router.get('/', (req, res) => {
    res.json({ playlists: metaPlaylists.list(req.user.id) });
});

/** POST /api/meta-playlists  { name, description?, sources?, tracks? } -> 201 { playlist }   (sources[0] = base) */
router.post('/', async (req, res) => {
    res.status(201).json({ playlist: await metaPlaylists.create(req.user.id, req.body) });
});

/** GET /api/meta-playlists/:id -> { playlist, sources, tracks, soundcloudLoading } */
router.get('/:id', async (req, res) => {
    res.json(await metaPlaylists.detail(req.user.id, req.params.id));
});

/** POST /api/meta-playlists/:id/tracks  { tracks } -> { playlist, added, duplicates } */
router.post('/:id/tracks', async (req, res) => {
    res.json(await metaPlaylists.addTracks(req.user.id, req.params.id, req.body));
});

/** POST /api/meta-playlists/:id/sources  { sources: [playlists] } -> { playlist, added, duplicates } */
router.post('/:id/sources', async (req, res) => {
    res.json(await metaPlaylists.addSources(req.user.id, req.params.id, req.body));
});

/** DELETE /api/meta-playlists/:id/sources/:platform/:sourceId -> { playlist }   (its tracks stay in the set) */
router.delete('/:id/sources/:platform/:sourceId', (req, res) => {
    const { id, platform, sourceId } = req.params;
    res.json({ playlist: metaPlaylists.removeSource(req.user.id, id, { platform, id: sourceId }) });
});

/** PATCH /api/meta-playlists/:id  { followSources } -> { playlist, added, marked }   (following starts with an update) */
router.patch('/:id', (req, res) => {
    res.json(metaPlaylists.setFollow(req.user.id, req.params.id, req.body));
});

/** PUT /api/meta-playlists/:id  { name, description? } -> { playlist } */
router.put('/:id', (req, res) => {
    res.json({ playlist: metaPlaylists.update(req.user.id, req.params.id, req.body) });
});

/** DELETE /api/meta-playlists/:id -> { success } */
router.delete('/:id', (req, res) => {
    metaPlaylists.remove(req.user.id, req.params.id);
    res.json({ success: true });
});

/** DELETE /api/meta-playlists/:id/tracks/:platform/:trackId -> { playlist } */
router.delete('/:id/tracks/:platform/:trackId', (req, res) => {
    const { id, platform, trackId } = req.params;
    res.json({ playlist: metaPlaylists.removeTrack(req.user.id, id, { platform, id: trackId }) });
});

/** PUT /api/meta-playlists/:id/reorder  { platform, id, position } (one move, 0 = first) -> { playlist } */
router.put('/:id/reorder', (req, res) => {
    res.json({ playlist: metaPlaylists.moveTrack(req.user.id, req.params.id, req.body) });
});

/**
 * Download from YouTube the tracks of the set (see youtubeRunService).
 * GET -> { run } (the last one, or null); POST { format? } -> 202 { run }; DELETE -> { run } (cancelled)
 */
router.get('/:id/youtube', (req, res) => {
    res.json({ run: youtubeRuns.get(req.user.id, req.params.id) });
});

router.post('/:id/youtube', async (req, res) => {
    res.status(202).json({ run: await youtubeRuns.start(req.user.id, req.params.id, req.body) });
});

router.delete('/:id/youtube', (req, res) => {
    res.json({ run: youtubeRuns.cancel(req.user.id, req.params.id) });
});

module.exports = router;
