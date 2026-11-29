require('dotenv').config();
const logger = require('./utils/logger');
const app = require('./app');
const { initDatabase } = require('./db/init');
const soundcloudLibrary = require('./services/soundcloudLibrary');

const PORT = process.env.PORT || 4000;

// Initialize database
try {
    initDatabase();
} catch (error) {
    logger.error('[Server] Database initialization failed', { error: error.stack });
    process.exit(1);
}

// SoundCloud content is only kept in memory: read it again at each start
soundcloudLibrary.preload();

// Start server
// HOST=127.0.0.1 keeps the API private to this machine (all interfaces when not set)
app.listen(PORT, process.env.HOST || undefined, (error) => {
    if (error) {
        logger.error(`[Server] Cannot listen on port ${PORT}`, { error: error.message });
        process.exit(1);
    }
    logger.info(`[Server] Playlist Finder API on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('[Server] SIGTERM received, shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    logger.info('[Server] SIGINT received, shutting down gracefully...');
    process.exit(0);
});
