/**
 * Authentication middleware
 * TODO: Implement proper JWT authentication with NextAuth
 */
function authMiddleware(req, res, next) {
    // For now, bypass auth in development
    if (process.env.NODE_ENV === 'development') {
        // Create a fake user for development
        req.user = {
            id: 1,
            email: 'dev@example.com'
        };
        return next();
    }

    // TODO: Implement real authentication
    const authHeader = req.headers.authorization;

    if (!authHeader) {
        return res.status(401).json({ error: 'No authorization header' });
    }

    // Extract token
    const token = authHeader.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({ error: 'No token provided' });
    }

    // TODO: Verify JWT token
    // For now, just pass through
    req.user = { id: 1 }; // Placeholder

    next();
}

module.exports = authMiddleware;
