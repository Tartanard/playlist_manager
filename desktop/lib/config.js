/**
 * What the application keeps for one user, in its data folder (%APPDATA%\Playlist Finder on Windows):
 *  - settings.json: what the user enters (Spotify keys, download folder)
 *  - secrets.json: keys made at the first start (the database encryption key and the two secrets shared
 *    between the servers). Never leave the machine; losing the encryption key makes the saved tokens unreadable.
 * and the environment of the two servers, which replaces the .env files of the development setup.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND_PORT = 3001; // Spotify only accepts this redirect address: 127.0.0.1, never localhost
const APP_URL = `http://127.0.0.1:${FRONTEND_PORT}`;
const REDIRECT_URI = `${APP_URL}/api/auth/spotify/callback`;

const EMPTY_SETTINGS = { spotifyClientId: '', spotifyClientSecret: '', downloadDir: '' };

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return null;
    }
}

function writeJson(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // written aside then renamed: a crash never leaves half a file
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(temporary, file);
}

function loadSettings(dataDir) {
    return { ...EMPTY_SETTINGS, ...(readJson(path.join(dataDir, 'settings.json')) ?? {}) };
}

function saveSettings(dataDir, settings) {
    const clean = {};
    for (const key of Object.keys(EMPTY_SETTINGS)) clean[key] = String(settings[key] ?? '').trim();
    writeJson(path.join(dataDir, 'settings.json'), clean);
    return clean;
}

/** The secrets, made once then kept */
function loadSecrets(dataDir) {
    const file = path.join(dataDir, 'secrets.json');
    const saved = readJson(file) ?? {};
    const secrets = {
        encryptionKey: saved.encryptionKey || crypto.randomBytes(32).toString('base64'),
        internalSecret: saved.internalSecret || crypto.randomBytes(32).toString('hex'),
        authSecret: saved.authSecret || crypto.randomBytes(32).toString('hex'),
    };
    if (JSON.stringify(saved) !== JSON.stringify(secrets)) writeJson(file, secrets);
    return secrets;
}

/** The Spotify keys are needed for anything: without them the application asks for them */
function isComplete(settings) {
    return Boolean(settings.spotifyClientId && settings.spotifyClientSecret);
}

/**
 * Environment of the two servers.
 * @param {object} o
 * @param {string} o.dataDir
 * @param {object} o.settings
 * @param {object} o.secrets
 * @param {number} o.backendPort
 * @param {string} o.binDir folder of yt-dlp, ffmpeg and ffprobe
 * @param {string} o.defaultDownloadDir used while the user chose none
 * @param {NodeJS.Platform} [o.platform]
 */
function serverEnvironments({ dataDir, settings, secrets, backendPort, binDir, defaultDownloadDir, platform = process.platform }) {
    const windows = platform === 'win32';
    const common = { ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' };
    // yt-dlp finds ffmpeg next to itself, and in the PATH
    const PATH = [binDir, process.env.PATH].filter(Boolean).join(windows ? ';' : ':');

    const backend = {
        ...process.env,
        ...common,
        PATH,
        PORT: String(backendPort),
        HOST: '127.0.0.1',
        LOG_LEVEL: 'info',
        DB_PATH: path.join(dataDir, 'playlist_finder.db'),
        ENCRYPTION_KEY: secrets.encryptionKey,
        INTERNAL_API_SECRET: secrets.internalSecret,
        SPOTIFY_CLIENT_ID: settings.spotifyClientId,
        SPOTIFY_CLIENT_SECRET: settings.spotifyClientSecret,
        SPOTIFY_REDIRECT_URI: REDIRECT_URI,
        FRONTEND_URL: APP_URL,
        CORS_ORIGIN: APP_URL,
        DOWNLOAD_DIR: settings.downloadDir || defaultDownloadDir,
        YTDLP_PATH: path.join(binDir, windows ? 'yt-dlp.exe' : 'yt-dlp'),
    };
    const frontend = {
        ...process.env,
        ...common,
        PORT: String(FRONTEND_PORT),
        HOSTNAME: '127.0.0.1',
        NEXTAUTH_URL: APP_URL,
        NEXTAUTH_SECRET: secrets.authSecret,
        INTERNAL_API_SECRET: secrets.internalSecret,
        BACKEND_URL: `http://127.0.0.1:${backendPort}`,
    };
    // never inherit the keys of a development shell
    for (const env of [backend, frontend]) for (const name of ['SYNC_EVERY_MINUTES', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) delete env[name];
    return { backend, frontend };
}

module.exports = {
    FRONTEND_PORT, APP_URL, REDIRECT_URI,
    loadSettings, saveSettings, loadSecrets, isComplete, serverEnvironments,
};
