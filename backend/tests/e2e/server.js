/**
 * Backend for the browser tests (frontend/e2e): a throw-away database with an account that is
 * already synced. SoundCloud is never called; Spotify is a fake held here (a "Refresh" reads it),
 * whose playlists the tests change through a control port (E2E_CONTROL_PORT).
 * The configuration comes from the environment (see frontend/playwright.config.ts).
 */
const fs = require('fs');
const http = require('http');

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
    playlist('followed', 'Followed mix', 10, false),
    // changed by the test of the sets that follow their sources (frontend/e2e/follow.spec.ts) only
    playlist('garden', 'Garden party', 2)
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

const content = {
    road: Array.from({ length: 120 }, (_, i) => track(`r${i + 1}`, `Road song ${i + 1}`, 'The Drivers')),
    ete: [track('e1', 'Éclipse', 'Zoé'), track('e2', 'Marée haute', 'Zoé'), track('r1', 'Road song 1', 'The Drivers')],
    garden: [track('g1', 'Pelouse', 'Les Tondeuses'), track('g2', 'Barbecue', 'Les Tondeuses')]
};
fill('road', content.road);
fill('ete', content.ete);
fill('garden', content.garden);
fill('followed', null);

/* ------------------------------------------------------------------ fake Spotify -- */

const ME = 'e2e-me';
const snapshots = { road: 1, ete: 1, followed: 1, garden: 1 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function paged(url, all) {
    const limit = Number(url.searchParams.get('limit') || 20);
    const offset = Number(url.searchParams.get('offset') || 0);
    let next = null;
    if (offset + limit < all.length) {
        const nextUrl = new URL(url);
        nextUrl.searchParams.set('offset', String(offset + limit));
        next = nextUrl.toString();
    }
    return json({ items: all.slice(offset, offset + limit), total: all.length, limit, offset, next });
}

function spotifyPlaylists() {
    return playlistModel.listRows(userId, 'spotify').map((row) => ({
        id: row.external_id,
        name: row.name,
        description: '',
        images: [],
        owner: row.is_owner ? { id: ME, display_name: 'E2E' } : { id: 'someone', display_name: 'Someone else' },
        collaborative: false,
        snapshot_id: `snap-${snapshots[row.external_id] ?? 1}`,
        items: { total: content[row.external_id]?.length ?? row.track_count },
        external_urls: { spotify: `https://open.spotify.com/playlist/${row.external_id}` }
    }));
}

const item = (t) => ({
    added_at: '2026-01-01T00:00:00Z',
    item: {
        id: t.externalId,
        type: 'track',
        name: t.title,
        artists: [{ name: t.artist }],
        album: { name: t.album, images: [] },
        duration_ms: t.durationMs,
        external_urls: { spotify: t.externalUrl },
        external_ids: {},
        is_local: false
    }
});

const realFetch = global.fetch;
global.fetch = async (input, options) => {
    const url = new URL(String(input));
    if (url.origin === 'https://accounts.spotify.com') {
        return json({ access_token: 'e2e', expires_in: 24 * 3600, scope: 'playlist-read-private' });
    }
    if (url.origin !== 'https://api.spotify.com') return realFetch(input, options);
    if (url.pathname === '/v1/me') return json({ id: ME, display_name: 'E2E' });
    if (url.pathname === '/v1/me/playlists') return paged(url, spotifyPlaylists());
    const m = url.pathname.match(/^\/v1\/playlists\/([^/]+)\/items$/);
    if (m && content[m[1]]) return paged(url, content[m[1]].map(item));
    if (m) return json({ error: { status: 403, message: 'Forbidden' } }, 403);
    return json({ error: { status: 404, message: 'Not found' } }, 404);
};

// POST /spotify/<playlist>/tracks { id, title, artist }: a track added to a playlist on "Spotify"
http.createServer((req, res) => {
    const m = req.url.match(/^\/spotify\/([^/]+)\/tracks$/);
    if (req.method !== 'POST' || !m || !content[m[1]]) {
        res.writeHead(404).end();
        return;
    }
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
        const { id, title, artist } = JSON.parse(body);
        content[m[1]].push(track(id, title, artist));
        snapshots[m[1]] += 1;
        res.writeHead(204).end();
    });
}).listen(Number(process.env.E2E_CONTROL_PORT), '127.0.0.1');

require('../../src/server');
