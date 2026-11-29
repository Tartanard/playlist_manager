#!/usr/bin/env node
/**
 * Copy the database while the application runs (SQLite online backup), and keep the latest copies.
 *
 *   node scripts/backup.js              one copy
 *   node scripts/backup.js --every 24   one copy now, then every 24 hours
 *
 * DB_PATH     database to copy (default: the one of the application)
 * BACKUP_DIR  where the copies go (default: <repository>/backups)
 * BACKUP_KEEP number of copies kept (default: 14)
 *
 * The tokens in a copy stay encrypted: it is only usable with the same ENCRYPTION_KEY.
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const NAME = /^playlist_finder-\d{8}-\d{9}\.db$/;

async function backup({ dbPath, dir, keep }) {
    fs.mkdirSync(dir, { recursive: true });
    // 2026-11-29T10:12:33.123Z -> 20261129-101233123 (UTC)
    const stamp = new Date().toISOString().replace(/[-:.Z]/g, '').replace('T', '-');
    const target = path.join(dir, `playlist_finder-${stamp}.db`);
    // written under another name first: an interrupted copy never looks like a backup
    const partial = `${target}.partial`;

    const db = new Database(dbPath, { fileMustExist: true });
    try {
        await db.backup(partial);
    } finally {
        db.close();
    }
    fs.chmodSync(partial, 0o600);
    fs.renameSync(partial, target);

    // only our own files are ever deleted
    const old = fs.readdirSync(dir).filter((f) => NAME.test(f)).sort().slice(0, -keep);
    for (const file of old) fs.rmSync(path.join(dir, file));
    return target;
}

async function main(args) {
    require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
    const backendDir = path.join(__dirname, '..');
    const options = {
        // a relative DB_PATH is relative to backend/, where the application starts
        dbPath: path.resolve(backendDir, process.env.DB_PATH || 'playlist_finder.db'),
        dir: path.resolve(process.env.BACKUP_DIR || path.join(backendDir, '../backups')),
        keep: Number(process.env.BACKUP_KEEP) > 0 ? Math.floor(Number(process.env.BACKUP_KEEP)) : 14
    };
    const hours = args[0] === '--every' ? Number(args[1]) : 0;
    if (args.length && !(hours > 0)) throw new Error('Usage: backup.js [--every <hours>]');

    const once = async () => console.log(`[Backup] ${await backup(options)}`);
    if (!hours) return once();

    // a failed copy is reported and tried again next time
    const attempt = () => once().catch((error) => console.error(`[Backup] Failed: ${error.message}`));
    await attempt();
    setInterval(attempt, hours * 3600 * 1000);
}

if (require.main === module) {
    main(process.argv.slice(2)).catch((error) => {
        console.error(`[Backup] Failed: ${error.message}`);
        process.exit(1);
    });
}

module.exports = { backup };
