const db = require('../config/database');
const logger = require('../utils/logger');

function initDatabase() {
    logger.info('[DB] Initializing database...');

    // Create users table
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE,
            username TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Create oauth_tokens table
    db.exec(`
        CREATE TABLE IF NOT EXISTS oauth_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            platform TEXT NOT NULL,
            access_token TEXT NOT NULL,
            refresh_token TEXT,
            expires_at DATETIME,
            scope TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            UNIQUE(user_id, platform)
        )
    `);

    // Create playlists table
    db.exec(`
        CREATE TABLE IF NOT EXISTS playlists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            platform TEXT NOT NULL,
            external_id TEXT,
            name TEXT NOT NULL,
            description TEXT,
            image_url TEXT,
            is_meta BOOLEAN DEFAULT 0,
            track_count INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            last_synced_at DATETIME,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            UNIQUE(user_id, platform, external_id)
        )
    `);

    // Create indexes for playlists
    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_playlists_user_platform
        ON playlists(user_id, platform)
    `);

    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_playlists_is_meta
        ON playlists(is_meta)
    `);

    // Create tracks table
    db.exec(`
        CREATE TABLE IF NOT EXISTS tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            platform TEXT NOT NULL,
            external_id TEXT NOT NULL,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            album TEXT,
            duration_ms INTEGER,
            image_url TEXT,
            external_url TEXT,
            isrc TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(platform, external_id)
        )
    `);

    // Create indexes for tracks
    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_tracks_platform_external
        ON tracks(platform, external_id)
    `);

    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_tracks_isrc
        ON tracks(isrc)
    `);

    // Create playlist_tracks junction table
    db.exec(`
        CREATE TABLE IF NOT EXISTS playlist_tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            playlist_id INTEGER NOT NULL,
            track_id INTEGER NOT NULL,
            position INTEGER,
            added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
            FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
            UNIQUE(playlist_id, track_id)
        )
    `);

    // Create indexes for playlist_tracks
    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_playlist_tracks_playlist
        ON playlist_tracks(playlist_id)
    `);

    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_playlist_tracks_track
        ON playlist_tracks(track_id)
    `);

    // ---------------------------------------------------- Sprint 3 additions --

    // Extra playlist metadata (added with ALTER TABLE so existing databases are migrated)
    addColumnIfMissing('playlists', 'owner_name', 'TEXT');
    addColumnIfMissing('playlists', 'is_owner', 'BOOLEAN DEFAULT 0');
    addColumnIfMissing('playlists', 'collaborative', 'BOOLEAN DEFAULT 0');
    addColumnIfMissing('playlists', 'external_url', 'TEXT');
    // Spotify snapshot_id: tracks are re-fetched only when it changed
    addColumnIfMissing('playlists', 'snapshot_id', 'TEXT');
    // 1 = content readable, 0 = not readable (Spotify Dev Mode: followed playlists), NULL = unknown
    addColumnIfMissing('playlists', 'items_accessible', 'BOOLEAN');
    addColumnIfMissing('playlists', 'tracks_synced_at', 'DATETIME');

    // When each platform was last synced for a user (also when the user has no playlist)
    db.exec(`
        CREATE TABLE IF NOT EXISTS platform_syncs (
            user_id INTEGER NOT NULL,
            platform TEXT NOT NULL,
            last_synced_at DATETIME NOT NULL,
            PRIMARY KEY (user_id, platform),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // ---------------------------------------------------- Sprint 4 additions --

    // Accounts are identified by the Spotify user id (an email can change). NULL on accounts
    // created before: filled at their next login. (UNIQUE ignores NULLs in SQLite.)
    addColumnIfMissing('users', 'spotify_id', 'TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_spotify_id ON users(spotify_id)');

    // ---------------------------------------------------- SoundCloud links --

    // Only the links typed by the user: SoundCloud content is never stored (memory only)
    db.exec(`
        CREATE TABLE IF NOT EXISTS soundcloud_sources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            kind TEXT NOT NULL,
            url TEXT NOT NULL,
            external_id TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id, url),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // ---------------------------------------------------- Sprint 7 additions --

    // Tracks of the meta-playlists (playlists.is_meta = 1). Only the platform and the track id:
    // SoundCloud content must not be stored, so there is no foreign key to `tracks`.
    db.exec(`
        CREATE TABLE IF NOT EXISTS meta_playlist_tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            playlist_id INTEGER NOT NULL,
            platform TEXT NOT NULL,
            external_id TEXT NOT NULL,
            position INTEGER NOT NULL,
            added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
            UNIQUE(playlist_id, platform, external_id)
        )
    `);

    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_meta_playlist_tracks_track
        ON meta_playlist_tracks(platform, external_id)
    `);

    // --------------------------------------------------- Sprint 14 additions --

    // Audio files of the download folder put in a set: meta_playlist_tracks holds
    // (platform 'local', SHA-256 of the content), and here is the name the file had when last
    // seen, used when its content changed (tags edited) or to name a file that is gone.
    // The folder is shared by all users, so is this table.
    db.exec(`
        CREATE TABLE IF NOT EXISTS local_files (
            hash TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // The YouTube video a downloaded file comes from (its name has only the title)
    addColumnIfMissing('local_files', 'video_id', 'TEXT');

    // --------------------------------------------------- Sprint 15 additions --

    // The downloaded audio of a platform track (found on YouTube): the file is a row of local_files.
    // One per track, shared by all users like the download folder. Identifiers only (SoundCloud too).
    db.exec(`
        CREATE TABLE IF NOT EXISTS track_files (
            platform TEXT NOT NULL,
            external_id TEXT NOT NULL,
            hash TEXT NOT NULL,
            video_id TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (platform, external_id)
        )
    `);

    // The platform tracks with no matching YouTube video: not searched again by a refresh.
    // closest: the nearest YouTube result (JSON), shown to the user.
    db.exec(`
        CREATE TABLE IF NOT EXISTS track_not_found (
            platform TEXT NOT NULL,
            external_id TEXT NOT NULL,
            reason TEXT NOT NULL,
            closest TEXT,
            searched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (platform, external_id)
        )
    `);

    // --------------------------------------------------- Sprint 16 additions --

    // A set can follow its source playlists: their new tracks are appended at each sync
    addColumnIfMissing('playlists', 'follow_sources', 'BOOLEAN DEFAULT 0');
    // When the set was last compared with its sources
    addColumnIfMissing('playlists', 'sources_synced_at', 'DATETIME');
    // A track that left every source it came from: kept in the set, marked (NULL = not marked)
    addColumnIfMissing('meta_playlist_tracks', 'source_removed_at', 'DATETIME');

    // The platform playlists a set was made from (identifiers only, SoundCloud too)
    db.exec(`
        CREATE TABLE IF NOT EXISTS meta_playlist_sources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            playlist_id INTEGER NOT NULL,
            platform TEXT NOT NULL,
            external_id TEXT NOT NULL,
            position INTEGER NOT NULL,
            added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            synced_at DATETIME,
            FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
            UNIQUE(playlist_id, platform, external_id)
        )
    `);

    // The track ids of each source at its last comparison (the platform is the source's)
    db.exec(`
        CREATE TABLE IF NOT EXISTS meta_playlist_source_tracks (
            source_id INTEGER NOT NULL,
            external_id TEXT NOT NULL,
            PRIMARY KEY (source_id, external_id),
            FOREIGN KEY (source_id) REFERENCES meta_playlist_sources(id) ON DELETE CASCADE
        )
    `);

    logger.info('[DB] Database initialized successfully!');
}

function addColumnIfMissing(table, column, definition) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some((c) => c.name === column)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}

module.exports = { initDatabase };
