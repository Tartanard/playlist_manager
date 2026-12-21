/**
 * Secrets of a Docker install, made at the first start then kept:
 *  - /data/secrets.env: ENCRYPTION_KEY and INTERNAL_API_SECRET, for the backend (the data volume only)
 *  - /shared/frontend.env: INTERNAL_API_SECRET and NEXTAUTH_SECRET, read by the frontend container
 * A value given in the environment wins (e.g. the ENCRYPTION_KEY of an older install).
 * Losing ENCRYPTION_KEY makes the saved tokens unreadable: it lives in the "data" volume, with the database.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');

const BACKEND_FILE = '/data/secrets.env';
const FRONTEND_FILE = '/shared/frontend.env';

function read(file) {
    const values = {};
    if (!fs.existsSync(file)) return values;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        const match = line.match(/^([A-Z_]+)='([^']*)'$/);
        if (match) values[match[1]] = match[2];
    }
    return values;
}

function write(file, values) {
    const text = Object.entries(values).map(([name, value]) => `${name}='${value}'\n`).join('');
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return;
    // written aside then renamed: a crash never leaves half a file
    fs.writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
}

const saved = { ...read(FRONTEND_FILE), ...read(BACKEND_FILE) };
const pick = (name, make) => {
    const value = process.env[name] || saved[name] || make();
    if (value.includes("'")) throw new Error(`${name} must not contain a quote`);
    return value;
};
const ENCRYPTION_KEY = pick('ENCRYPTION_KEY', () => crypto.randomBytes(32).toString('base64'));
const INTERNAL_API_SECRET = pick('INTERNAL_API_SECRET', () => crypto.randomBytes(32).toString('hex'));
const NEXTAUTH_SECRET = pick('NEXTAUTH_SECRET', () => crypto.randomBytes(32).toString('hex'));

write(BACKEND_FILE, { ENCRYPTION_KEY, INTERNAL_API_SECRET });
write(FRONTEND_FILE, { INTERNAL_API_SECRET, NEXTAUTH_SECRET });
