const Database = require('better-sqlite3');
const path = require('path');
const logger = require('../utils/logger');

const dbPath = process.env.DB_PATH || path.join(__dirname, '../../playlist_finder.db');

const db = new Database(dbPath, {
    // SQL queries, only with LOG_LEVEL=debug
    verbose: logger.isDebugEnabled() ? (sql) => logger.debug(sql) : null
});

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Performance optimizations
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

module.exports = db;
