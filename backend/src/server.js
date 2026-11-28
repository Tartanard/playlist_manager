require('dotenv').config();
const app = require('./app');
const { initDatabase } = require('./db/init');
const soundcloudLibrary = require('./services/soundcloudLibrary');

const PORT = process.env.PORT || 4000;

// Initialize database
try {
    initDatabase();
} catch (error) {
    console.error('[Server] Database initialization failed:', error);
    process.exit(1);
}

// SoundCloud content is only kept in memory: read it again at each start
soundcloudLibrary.preload();

// Start server
app.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════╗
║                                                   ║
║    🎵  Playlist Finder API Server                ║
║                                                   ║
║    Status: Running                                ║
║    Port: ${PORT}                                     ║
║    Environment: ${process.env.NODE_ENV || 'development'}                     ║
║    Health: http://localhost:${PORT}/health            ║
║                                                   ║
╚═══════════════════════════════════════════════════╝
    `);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('[Server] SIGTERM received, shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('[Server] SIGINT received, shutting down gracefully...');
    process.exit(0);
});
