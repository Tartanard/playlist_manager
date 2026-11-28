const express = require('express');
const router = express.Router();
const soundcloudService = require('../services/soundcloudService');
const authMiddleware = require('../middleware/auth');

/**
 * GET /api/soundcloud/playlist
 * Fetch SoundCloud playlist
 */
router.get('/playlist', authMiddleware, async (req, res, next) => {
    const { url, official } = req.query;

    if (!url) {
        return res.status(400).json({
            error: 'Missing required parameter: url'
        });
    }

    if (!url.includes('soundcloud.com')) {
        return res.status(400).json({
            error: 'Invalid SoundCloud URL'
        });
    }

    try {
        const forceOfficial = official === 'true';
        const playlist = await soundcloudService.getPlaylist(url, forceOfficial);

        res.json({
            success: true,
            data: playlist
        });

    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/soundcloud/track
 * Fetch SoundCloud track
 */
router.get('/track', authMiddleware, async (req, res, next) => {
    const { url } = req.query;

    if (!url) {
        return res.status(400).json({
            error: 'Missing required parameter: url'
        });
    }

    if (!url.includes('soundcloud.com')) {
        return res.status(400).json({
            error: 'Invalid SoundCloud URL'
        });
    }

    try {
        const track = await soundcloudService.getTrack(url);

        res.json({
            success: true,
            data: track
        });

    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/soundcloud/clear-cache
 * Clear SoundCloud cache
 */
router.post('/clear-cache', authMiddleware, (req, res) => {
    soundcloudService.clearCache();
    res.json({
        success: true,
        message: 'SoundCloud cache cleared'
    });
});

module.exports = router;
