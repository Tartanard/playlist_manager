const express = require('express');
const router = express.Router();

const spotifyService = require('../services/spotifyService');
const userModel = require('../models/userModel');
const stateStore = require('../utils/oauthStateStore');
const internalAuth = require('../middleware/internalAuth');
const { apiLimiter, loginLimiter } = require('../middleware/rateLimit');
const logger = require('../utils/logger');

const { PLATFORM } = spotifyService;

/**
 * All routes here are meant to be called by the Next.js server (BFF), not by the browser.
 * They are protected by the shared INTERNAL_API_SECRET (see middleware/internalAuth.js).
 */

/**
 * GET /api/auth/spotify/login
 * Start the OAuth flow: generate state + PKCE, remember them, return the Spotify URL.
 */
router.get('/login', internalAuth.secretOnly, loginLimiter, (req, res, next) => {
    try {
        const state = spotifyService.generateState();
        const codeVerifier = spotifyService.generateCodeVerifier();

        // Build the URL first: throws if Spotify is not configured, so we store nothing for nothing
        const authUrl = spotifyService.generateAuthUrl(state, codeVerifier);
        stateStore.save(state, codeVerifier);

        res.json({ success: true, authUrl, state });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/auth/spotify/callback?code=...&state=...
 * Finish the OAuth flow. Called by the BFF with the params Spotify sent to the frontend.
 * Returns the user as JSON; the BFF is responsible for creating the session and redirecting.
 */
router.get('/callback', internalAuth.secretOnly, loginLimiter, async (req, res, next) => {
    const { code, state, error: spotifyError } = req.query;

    try {
        if (typeof state !== 'string' || !state) {
            return res.status(400).json({ error: 'Missing state', code: 'invalid_state' });
        }

        // Consume the state first, even when Spotify reports an error: it is single-use
        const codeVerifier = stateStore.consume(state);
        if (!codeVerifier) {
            return res.status(400).json({
                error: 'Invalid or expired state',
                code: 'invalid_state'
            });
        }

        if (spotifyError) {
            // e.g. access_denied when the user refuses the consent screen
            return res.status(400).json({
                error: `Spotify authorization failed: ${String(spotifyError)}`,
                code: String(spotifyError) === 'access_denied' ? 'access_denied' : 'authorization_failed'
            });
        }

        if (typeof code !== 'string' || !code) {
            return res.status(400).json({ error: 'Missing code', code: 'missing_code' });
        }

        const tokens = await spotifyService.exchangeCodeForTokens(code, codeVerifier);
        const profile = await spotifyService.getUserProfile(tokens.accessToken);

        // The Spotify id is the account key. The scope user-read-email should always give the
        // email, but fall back to a placeholder rather than failing the login.
        const user = userModel.findOrCreateSpotifyUser({
            spotifyId: profile.id,
            email: profile.email || `${profile.id}@spotify.invalid`,
            username: profile.displayName || profile.id
        });

        userModel.saveTokens(user.id, PLATFORM, tokens);

        logger.info(`[Auth] Spotify login OK for user ${user.id}${user.created ? ' (new)' : ''}`);

        res.json({
            success: true,
            user: { id: user.id, email: user.email, username: user.username },
            created: user.created
        });
    } catch (error) {
        logger.warn(`[Auth] Spotify callback failed: ${error.message}`);
        next(error);
    }
});

/**
 * GET /api/auth/spotify/status
 * Is the user connected? Refreshes the access token on the way if it is about to expire.
 */
router.get('/status', internalAuth, apiLimiter, async (req, res, next) => {
    try {
        const tokens = userModel.getTokens(req.user.id, PLATFORM);
        if (!tokens) {
            return res.json({ connected: false });
        }

        try {
            await spotifyService.getValidAccessToken(req.user.id);
        } catch (error) {
            if (error.status === 401) {
                // refresh token revoked/missing: not usable anymore
                return res.json({ connected: false, reason: error.code });
            }
            throw error;
        }

        const fresh = userModel.getTokens(req.user.id, PLATFORM);
        res.json({ connected: true, expiresAt: fresh.expiresAt, scope: fresh.scope });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/spotify/refresh
 * Force a token refresh (useful to test the refresh flow).
 */
router.post('/refresh', internalAuth, apiLimiter, async (req, res, next) => {
    try {
        await spotifyService.refreshStoredToken(req.user.id);
        const tokens = userModel.getTokens(req.user.id, PLATFORM);
        res.json({ success: true, expiresAt: tokens.expiresAt });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/spotify/logout
 * Delete the stored Spotify tokens of the user.
 */
router.post('/logout', internalAuth, apiLimiter, (req, res, next) => {
    try {
        const deleted = userModel.deleteTokens(req.user.id, PLATFORM);
        logger.info(`[Auth] Spotify logout for user ${req.user.id} (tokens deleted: ${deleted})`);
        res.json({ success: true, deleted });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
