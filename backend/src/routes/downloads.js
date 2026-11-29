const express = require('express');
const router = express.Router();

const internalAuth = require('../middleware/internalAuth');
const { apiLimiter } = require('../middleware/rateLimit');
const downloads = require('../services/downloadService');

/**
 * Audio downloads from YouTube links, called by the Next.js server (BFF).
 * job: { id, url, format, playlist, status: queued|running|done|error|cancelled, progress,
 *        title, itemIndex, itemCount, files, error, createdAt, finishedAt }
 */
router.use(internalAuth, apiLimiter);

/**
 * GET /api/downloads -> { enabled, directory, jobs, files } (newest first)
 * files: audio files of the folder, { name, size, modifiedAt }; null when it cannot be read
 */
router.get('/', async (req, res) => {
    res.json(await downloads.list(req.user.id));
});

/** POST /api/downloads  { url, format?: 'm4a'|'mp3', playlist? } -> 202 { job } */
router.post('/', (req, res) => {
    res.status(202).json({ job: downloads.create(req.user.id, req.body) });
});

/** DELETE /api/downloads/:id -> { job }   (cancels an unfinished job, forgets a finished one) */
router.delete('/:id', (req, res) => {
    res.json({ job: downloads.remove(req.user.id, req.params.id) });
});

module.exports = router;
