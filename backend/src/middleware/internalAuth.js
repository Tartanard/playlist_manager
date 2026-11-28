const crypto = require('crypto');

/**
 * Authenticates calls coming from the Next.js server (BFF).
 *
 * The browser never talks to these routes directly: the Next.js API routes read the
 * user's NextAuth session, then call the backend with
 *   x-internal-secret: <INTERNAL_API_SECRET>   (shared secret, server-to-server only)
 *   x-user-id:         <backend user id from the session>
 *
 * Fails closed: if INTERNAL_API_SECRET is not configured, every call is refused.
 */
function safeEqual(a, b) {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function secretOnly(req, res, next) {
    const secret = process.env.INTERNAL_API_SECRET;

    if (!secret) {
        return res.status(503).json({ error: 'INTERNAL_API_SECRET is not configured on the server' });
    }

    const provided = req.headers['x-internal-secret'];
    if (!provided || !safeEqual(provided, secret)) {
        return res.status(401).json({ error: 'Invalid internal credentials' });
    }

    next();
}

function internalAuth(req, res, next) {
    secretOnly(req, res, (err) => {
        if (err) return next(err);
        if (res.headersSent) return;
        withUser(req, res, next);
    });
}

function withUser(req, res, next) {
    const userId = Number(req.headers['x-user-id']);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({ error: 'Missing or invalid x-user-id' });
    }

    req.user = { id: userId };
    next();
}

module.exports = internalAuth; // secret + x-user-id
module.exports.secretOnly = secretOnly; // secret only (login / callback: no user yet)
