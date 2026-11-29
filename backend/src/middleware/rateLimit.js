const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

/**
 * Request limits. Every call comes from the Next.js server, so the IP address says nothing:
 * the limits are per user (x-user-id, checked by internalAuth before), or global for the
 * login routes, where there is no user yet.
 *
 * Off in the tests unless the limit is set in the environment.
 */
function limiter(envName, fallback) {
    const configured = Number(process.env[envName]);
    return rateLimit({
        windowMs: 60 * 1000,
        limit: configured > 0 ? configured : fallback,
        skip: () => process.env.NODE_ENV === 'test' && !process.env[envName],
        keyGenerator: (req) => (req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip)),
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        handler: (req, res, next, options) => {
            const retryAfter = Math.ceil(options.windowMs / 1000);
            res.set('Retry-After', String(retryAfter));
            res.status(429).json({ error: 'Too many requests', code: 'too_many_requests', retryAfter });
        }
    });
}

module.exports = {
    /** every authenticated route */
    apiLimiter: limiter('RATE_LIMIT_API', 300),
    /** adding a SoundCloud link calls SoundCloud */
    soundcloudAddLimiter: limiter('RATE_LIMIT_SOUNDCLOUD_ADD', 10),
    /** starting and finishing a Spotify login */
    loginLimiter: limiter('RATE_LIMIT_LOGIN', 30)
};
