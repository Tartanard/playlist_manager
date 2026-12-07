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

module.exports = router;
