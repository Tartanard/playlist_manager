/**
 * Global error handler middleware
 */
const logger = require('../utils/logger');
function errorHandler(err, req, res, next) {
    // Our own client errors are expected: one line. Anything else keeps its stack.
    const expected = (err.status || err.statusCode || 500) < 500;
    logger.log(expected ? 'warn' : 'error', `[Error] ${err.message}`, expected ? {} : { error: err.stack });

    // Default error
    let status = err.status || err.statusCode || 500;
    let message = err.message || 'Internal Server Error';

    // Handle specific error types
    if (err.name === 'ValidationError') {
        status = 400;
        message = err.message;
    }

    if (err.name === 'UnauthorizedError') {
        status = 401;
        message = 'Unauthorized';
    }

    // Don't leak error details in production
    if (process.env.NODE_ENV === 'production' && status === 500) {
        message = 'Internal Server Error';
    }

    if (err.name === 'SpotifyError' && err.retryAfter != null) {
        res.set('Retry-After', String(err.retryAfter));
    }

    res.status(status).json({
        error: message,
        // Machine-readable code for our own errors only (never leak codes of other libraries)
        ...(['SpotifyError', 'SoundCloudError', 'MetaPlaylistError', 'DownloadError', 'YoutubeRunError'].includes(err.name) && err.code && { code: err.code }),
        ...(err.name === 'SpotifyError' && err.retryAfter != null && { retryAfter: err.retryAfter }),
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
}

module.exports = errorHandler;
