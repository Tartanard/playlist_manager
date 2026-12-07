const express = require('express');
const router = express.Router();

const internalAuth = require('../middleware/internalAuth');
const { apiLimiter } = require('../middleware/rateLimit');
const scheduler = require('../services/syncScheduler');

/** Automatic sync, called by the Next.js server (BFF). */
router.use(internalAuth, apiLimiter);

/** GET /api/sync -> { enabled, everyMinutes, nextRunAt, running, spotifyReconnect, last } */
router.get('/', (req, res) => {
    res.json(scheduler.status(req.user.id));
});

/**
 * POST /api/sync -> 202 { ...status }: sync this account now (Spotify, SoundCloud, followed sets),
 * in the background; GET tells when it is over (running false) and gives its report.
 */
router.post('/', (req, res) => {
    scheduler.refreshUser(req.user.id).catch(() => {}); // errors are in the report and the logs
    res.status(202).json(scheduler.status(req.user.id));
});

module.exports = router;
