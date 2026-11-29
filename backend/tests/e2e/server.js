/**
 * Backend for the browser tests (frontend/e2e): a throw-away database with an account that is
 * already synced, so that neither Spotify nor SoundCloud is ever called.
 * The configuration comes from the environment (see frontend/playwright.config.ts).
 */
const fs = require('fs');

const { DB_PATH } = process.env;
if (!DB_PATH || !DB_PATH.includes('e2e')) {
    throw new Error('DB_PATH must name a throw-away "e2e" database: it is deleted at each start');
}
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(DB_PATH + suffix, { force: true });

const { initDatabase } = require('../../src/db/init');
const userModel = require('../../src/models/userModel');
const playlistModel = require('../../src/models/playlistModel');

initDatabase();

// first account of an empty database: id 1, the one the tests sign in as
const userId = userModel.createUser('e2e@example.test', 'E2E');
userModel.saveTokens(userId, 'spotify', { accessToken: 'e2e', refreshToken: 'e2e', expiresIn: 24 * 3600 });

const playlist = (externalId, name, trackCount, isOwner = true) => ({
    externalId,
    name,
    trackCount,
    isOwner,
    ownerName: isOwner ? 'E2E' : 'Someone else'
});

playlistModel.syncPlaylists(userId, 'spotify', [
    playlist('road', 'Road trip', 120),
    playlist('ete', 'Été à la plage, une playlist au nom vraiment très long pour les petits écrans', 3),
    playlist('followed', 'Followed mix', 10, false)
]);

const track = (id, title, artist) => ({
    externalId: id,
    title,
    artist,
    album: 'Album',
    durationMs: 200000,
    externalUrl: `https://open.spotify.com/track/${id}`
});

const fill = (externalId, tracks) => {
    const row = playlistModel.findRow(userId, 'spotify', externalId);
    playlistModel.replacePlaylistTracks(row.id, 'spotify', { accessible: tracks !== null, tracks: (tracks ?? []).map((t, position) => ({ ...t, position })) });
};

fill('road', Array.from({ length: 120 }, (_, i) => track(`r${i + 1}`, `Road song ${i + 1}`, 'The Drivers')));
fill('ete', [track('e1', 'Éclipse', 'Zoé'), track('e2', 'Marée haute', 'Zoé'), track('r1', 'Road song 1', 'The Drivers')]);
fill('followed', null);

require('../../src/server');
