require('dotenv').config();
const logger = require('./utils/logger');
const app = require('./app');
const { initDatabase } = require('./db/init');
const soundcloudLibrary = require('./services/soundcloudLibrary');
const downloads = require('./services/downloadService');
const youtubeRuns = require('./services/youtubeRunService');
const follow = require('./services/setFollowService');
const syncScheduler = require('./services/syncScheduler');
const setRefresh = require('./services/setRefreshService');

const PORT = process.env.PORT || 4000;

// Initialize database
try {
    initDatabase();
} catch (error) {
    logger.error('[Server] Database initialization failed', { error: error.stack });
    process.exit(1);
}

// SoundCloud content is only kept in memory: read it again at each start, then update the sets
// that follow their sources (a SoundCloud playlist may have changed while the server was off)
for (const userId of soundcloudLibrary.preload()) follow.afterSoundcloudLoad(userId);

// Automatic sync of the playlists (SYNC_EVERY_MINUTES, off when empty)
syncScheduler.start();

// Start server
// HOST=127.0.0.1 keeps the API private to this machine (all interfaces when not set)
app.listen(PORT, process.env.HOST || undefined, (error) => {
    if (error) {
        logger.error(`[Server] Cannot listen on port ${PORT}`, { error: error.message });
        process.exit(1);
    }
    logger.info(`[Server] Playlist Finder API on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
});

// Graceful shutdown: running downloads are separate process groups, they must be stopped here
let shuttingDown = false;
function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`[Server] ${signal} received, shutting down gracefully...`);
    syncScheduler.stop();
    setRefresh.shutdown(); // no new run of a followed set
    youtubeRuns.shutdown(); // then: a run would queue its next download
    downloads.shutdown()
        .catch((error) => logger.error('[Server] Cannot stop the downloads', { error: error.message }))
        .finally(() => process.exit(0));
}

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => shutdown(signal));
