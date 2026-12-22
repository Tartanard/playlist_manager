const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../lib/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pf-desktop-'));

test('the secrets are made once, then kept', () => {
    const dir = tmp();
    const first = config.loadSecrets(dir);
    assert.equal(Buffer.from(first.encryptionKey, 'base64').length, 32);
    assert.match(first.internalSecret, /^[0-9a-f]{64}$/);
    assert.deepEqual(config.loadSecrets(dir), first);
});

test('a damaged secrets file is replaced, not fatal', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'secrets.json'), '{ not json');
    assert.ok(config.loadSecrets(dir).encryptionKey);
});

test('settings are trimmed and unknown fields dropped', () => {
    const dir = tmp();
    config.saveSettings(dir, { spotifyClientId: ' id ', spotifyClientSecret: 's', downloadDir: '', other: 'x' });
    assert.deepEqual(config.loadSettings(dir), { spotifyClientId: 'id', spotifyClientSecret: 's', downloadDir: '' });
});

test('the application asks for the Spotify keys until both are there', () => {
    assert.equal(config.isComplete(config.loadSettings(tmp())), false);
    assert.equal(config.isComplete({ spotifyClientId: 'a', spotifyClientSecret: '' }), false);
    assert.equal(config.isComplete({ spotifyClientId: 'a', spotifyClientSecret: 'b' }), true);
});

test('the servers get the same secret, the Spotify redirect address and the backend port', () => {
    const secrets = { encryptionKey: 'k', internalSecret: 's', authSecret: 'a' };
    const settings = { spotifyClientId: 'id', spotifyClientSecret: 'sec', downloadDir: '' };
    const { backend, frontend } = config.serverEnvironments({
        dataDir: '/data', settings, secrets, backendPort: 5555, binDir: '/bin', defaultDownloadDir: '/music', platform: 'linux',
    });
    assert.equal(backend.INTERNAL_API_SECRET, frontend.INTERNAL_API_SECRET);
    assert.equal(frontend.BACKEND_URL, 'http://127.0.0.1:5555');
    assert.equal(backend.PORT, '5555');
    assert.equal(backend.HOST, '127.0.0.1');
    assert.equal(backend.SPOTIFY_REDIRECT_URI, 'http://127.0.0.1:3001/api/auth/spotify/callback');
    assert.equal(frontend.NEXTAUTH_URL, 'http://127.0.0.1:3001');
    assert.equal(backend.DOWNLOAD_DIR, '/music');
    assert.equal(backend.DB_PATH, path.join('/data', 'playlist_finder.db'));
    assert.ok(backend.PATH.startsWith('/bin:'));
});

test('on Windows: yt-dlp.exe and a PATH with semicolons', () => {
    const { backend } = config.serverEnvironments({
        dataDir: 'C:\\d', settings: { downloadDir: 'D:\\Music' }, secrets: {}, backendPort: 1, binDir: 'C:\\bin', defaultDownloadDir: 'x', platform: 'win32',
    });
    assert.ok(backend.YTDLP_PATH.endsWith('yt-dlp.exe'));
    assert.ok(backend.PATH.startsWith('C:\\bin;'));
    assert.equal(backend.DOWNLOAD_DIR, 'D:\\Music');
});

test('the environment of a development shell does not leak into the servers', () => {
    process.env.SYNC_EVERY_MINUTES = '5';
    try {
        const { backend } = config.serverEnvironments({ dataDir: '/d', settings: {}, secrets: {}, backendPort: 1, binDir: '/b', defaultDownloadDir: '/m' });
        assert.equal(backend.SYNC_EVERY_MINUTES, undefined);
    } finally {
        delete process.env.SYNC_EVERY_MINUTES;
    }
});
