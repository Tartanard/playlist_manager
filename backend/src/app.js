const express = require('express');
const cors = require('cors');
const errorHandler = require('./middleware/errorHandler');

// Routes
const spotifyRoutes = require('./routes/spotify');
const playlistRoutes = require('./routes/playlists');
const metaPlaylistRoutes = require('./routes/metaPlaylists');

const app = express();

// Middleware
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://127.0.0.1:3001',
    credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        env: process.env.NODE_ENV
    });
});

// API Routes
app.use('/api/auth/spotify', spotifyRoutes);
app.use('/api/playlists', playlistRoutes);
app.use('/api/meta-playlists', metaPlaylistRoutes);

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
