const express = require('express');
const cors = require('cors');
const errorHandler = require('./middleware/errorHandler');
const db = require('./config/database');
const logger = require('./utils/logger');

// Routes
const spotifyRoutes = require('./routes/spotify');
const playlistRoutes = require('./routes/playlists');
const metaPlaylistRoutes = require('./routes/metaPlaylists');
const downloadRoutes = require('./routes/downloads');
const syncRoutes = require('./routes/sync');

const app = express();

// Middleware
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://127.0.0.1:3001',
    credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging, once answered. Never the query string: it carries the OAuth code.
app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    const path = req.originalUrl.split('?')[0];
    res.on('finish', () => {
        const level = res.statusCode >= 500 ? 'error' : path === '/health' ? 'debug' : 'info';
        logger.log(level, `${req.method} ${path} ${res.statusCode}`, {
            durationMs: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
            ...(req.user && { userId: req.user.id })
        });
    });
    next();
});

// Health check: the server answers and the database can be read
app.get('/health', (req, res) => {
    let database = 'ok';
    try {
        db.prepare('SELECT 1').get();
    } catch (error) {
        database = 'error';
        logger.error('[Health] Database check failed', { error: error.message });
    }
    res.status(database === 'ok' ? 200 : 503).json({
        status: database === 'ok' ? 'ok' : 'error',
        database,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        env: process.env.NODE_ENV
    });
});

// API Routes
app.use('/api/auth/spotify', spotifyRoutes);
app.use('/api/playlists', playlistRoutes);
app.use('/api/meta-playlists', metaPlaylistRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/api/sync', syncRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Not Found',
        path: req.path
    });
});

// Error handler (must be last)
app.use(errorHandler);

module.exports = app;
