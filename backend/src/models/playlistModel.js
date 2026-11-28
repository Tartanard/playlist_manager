const db = require('../config/database');
const { fold } = require('../utils/text');

// Used by the search queries: SQLite alone cannot ignore accents
db.function('fold', { deterministic: true }, fold);

const MAX_SEARCH_TERMS = 10;
const MAX_TRACK_RESULTS = 200;

/**
 * Cache of the platform playlists and their tracks.
 *
 * Duplicates: `playlist_tracks` has UNIQUE(playlist_id, track_id). A track present twice in a
 * Spotify playlist is stored once, at its first position (INSERT OR IGNORE). `track_count`
 * keeps the total announced by the platform.
 */

function toBool(value) {
    return value === null || value === undefined ? null : Boolean(value);
}

/** DB row -> API object */
function formatPlaylist(row) {
    return {
        id: row.external_id,
        platform: row.platform,
        name: row.name,
        description: row.description,
        imageUrl: row.image_url,
        trackCount: row.track_count,
        storedTrackCount: row.stored_track_count ?? 0,
        ownerName: row.owner_name,
        isOwner: Boolean(row.is_owner),
        collaborative: Boolean(row.collaborative),
        accessible: toBool(row.items_accessible),
        externalUrl: row.external_url,
        lastSyncedAt: row.last_synced_at,
        tracksSyncedAt: row.tracks_synced_at,
        lastAddedAt: row.last_added_at ?? null
    };
}

function formatTrack(row) {
    return {
        id: row.external_id,
        platform: row.platform,
        title: row.title,
        artist: row.artist,
        album: row.album,
        durationMs: row.duration_ms,
        imageUrl: row.image_url,
        externalUrl: row.external_url,
        isrc: row.isrc,
        position: row.position,
        addedAt: row.added_at
    };
}

const SELECT_PLAYLISTS = `
    SELECT p.*,
           (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS stored_track_count,
           (SELECT MAX(pt.added_at) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS last_added_at
    FROM playlists p
`;

/** Playlists of a user for a platform (raw rows), in name order */
function listRows(userId, platform) {
    return db
        .prepare(`${SELECT_PLAYLISTS} WHERE p.user_id = ? AND p.platform = ? AND p.is_meta = 0
                  ORDER BY p.name COLLATE NOCASE, p.id`)
        .all(userId, platform);
}

function listPlaylists(userId, platform) {
    return listRows(userId, platform).map(formatPlaylist);
}

/** Raw row of a playlist, only if it belongs to the user */
function findRow(userId, platform, externalId) {
    return db
        .prepare(`${SELECT_PLAYLISTS} WHERE p.user_id = ? AND p.platform = ? AND p.external_id = ?`)
        .get(userId, platform, externalId);
}

function findPlaylist(userId, platform, externalId) {
    const row = findRow(userId, platform, externalId);
    return row ? formatPlaylist(row) : null;
}

const upsertPlaylistStmt = () => db.prepare(`
    INSERT INTO playlists (user_id, platform, external_id, name, description, image_url, track_count,
                           owner_name, is_owner, collaborative, external_url, last_synced_at)
    VALUES (@userId, @platform, @externalId, @name, @description, @imageUrl, @trackCount,
            @ownerName, @isOwner, @collaborative, @externalUrl, @now)
    ON CONFLICT(user_id, platform, external_id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        image_url = excluded.image_url,
        track_count = excluded.track_count,
        owner_name = excluded.owner_name,
        is_owner = excluded.is_owner,
        collaborative = excluded.collaborative,
        external_url = excluded.external_url,
        last_synced_at = excluded.last_synced_at,
        updated_at = CURRENT_TIMESTAMP
`);

/**
 * Replace the cached playlist list of a user for a platform:
 * upsert every given playlist, delete the ones that disappeared (with their track links).
 * Runs in a single transaction.
 *
 * @param {Array<{externalId, name, description, imageUrl, trackCount, ownerName, isOwner,
 *                collaborative, externalUrl}>} playlists
 */
const syncPlaylists = db.transaction((userId, platform, playlists, now = new Date().toISOString()) => {
    const upsert = upsertPlaylistStmt();
    for (const p of playlists) {
        upsert.run({
            userId,
            platform,
            externalId: p.externalId,
            name: p.name,
            description: p.description ?? null,
            imageUrl: p.imageUrl ?? null,
            trackCount: p.trackCount ?? 0,
            ownerName: p.ownerName ?? null,
            isOwner: p.isOwner ? 1 : 0,
            collaborative: p.collaborative ? 1 : 0,
            externalUrl: p.externalUrl ?? null,
            now
        });
    }

    const keep = new Set(playlists.map((p) => p.externalId));
    const existing = db
        .prepare('SELECT id, external_id FROM playlists WHERE user_id = ? AND platform = ? AND is_meta = 0')
        .all(userId, platform);
    const del = db.prepare('DELETE FROM playlists WHERE id = ?');
    let removed = 0;
    for (const row of existing) {
        if (!keep.has(row.external_id)) {
            del.run(row.id); // playlist_tracks rows go with it (ON DELETE CASCADE)
            removed += 1;
        }
    }

    db.prepare(`
        INSERT INTO platform_syncs (user_id, platform, last_synced_at) VALUES (?, ?, ?)
        ON CONFLICT(user_id, platform) DO UPDATE SET last_synced_at = excluded.last_synced_at
    `).run(userId, platform, now);

    return { upserted: playlists.length, removed };
});

/**
 * Replace the tracks of a cached playlist (single transaction).
 *  - tracks are upserted in `tracks` (shared between users, keyed by platform + external id);
 *    an ISRC already known is never erased by a response without ISRC
 *  - the playlist links are rebuilt from scratch, in order
 *
 * @param {number} playlistDbId
 * @param {{accessible: boolean, tracks: Array, snapshotId?: string|null}} content
 */
const replacePlaylistTracks = db.transaction((playlistDbId, platform, content, now = new Date().toISOString()) => {
    const { accessible, tracks = [], snapshotId = null } = content;

    db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?').run(playlistDbId);

    if (accessible) {
        const upsertTrack = db.prepare(`
            INSERT INTO tracks (platform, external_id, title, artist, album, duration_ms, image_url, external_url, isrc)
            VALUES (@platform, @externalId, @title, @artist, @album, @durationMs, @imageUrl, @externalUrl, @isrc)
            ON CONFLICT(platform, external_id) DO UPDATE SET
                title = excluded.title,
                artist = excluded.artist,
                album = excluded.album,
                duration_ms = excluded.duration_ms,
                image_url = excluded.image_url,
                external_url = excluded.external_url,
                isrc = COALESCE(excluded.isrc, tracks.isrc)
            RETURNING id
        `);
        const link = db.prepare(`
            INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position, added_at)
            VALUES (?, ?, ?, ?)
        `);

        for (const t of tracks) {
            const { id: trackId } = upsertTrack.get({
                platform,
                externalId: t.externalId,
                title: t.title,
                artist: t.artist,
                album: t.album ?? null,
                durationMs: t.durationMs ?? null,
                imageUrl: t.imageUrl ?? null,
                externalUrl: t.externalUrl ?? null,
                isrc: t.isrc ?? null
            });
            link.run(playlistDbId, trackId, t.position, t.addedAt ?? null);
        }
    }

    db.prepare(`
        UPDATE playlists
        SET items_accessible = ?, snapshot_id = ?, tracks_synced_at = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(accessible ? 1 : 0, accessible ? snapshotId : null, now, playlistDbId);
});

/** Tracks of a cached playlist, in playlist order */
function getPlaylistTracks(playlistDbId) {
    return db
        .prepare(`
            SELECT t.*, pt.position, pt.added_at
            FROM playlist_tracks pt
            JOIN tracks t ON t.id = pt.track_id
            WHERE pt.playlist_id = ?
            ORDER BY pt.position, pt.id
        `)
        .all(playlistDbId)
        .map(formatTrack);
}

/** Folded words of a search query */
function searchTerms(query) {
    return fold(query).split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_TERMS);
}

/**
 * Search the cached playlists and tracks of a user, ignoring case and accents.
 * Every word of the query must appear: in the playlist name, or in the track title + artist.
 *
 * @param {string|null} [platform] only search this platform
 * @returns {{playlists: Array, tracks: Array, totalTracks: number}} each track carries the
 *   user's playlists that contain it; at most MAX_TRACK_RESULTS tracks are returned
 */
function search(userId, query, platform = null) {
    const terms = searchTerms(query);
    if (terms.length === 0) return { playlists: [], tracks: [], totalTracks: 0 };

    // instr() rather than LIKE: '%' and '_' typed by the user are ordinary characters
    const matches = (expression) => terms.map(() => `instr(fold(${expression}), ?) > 0`).join(' AND ');

    const playlists = db
        .prepare(`${SELECT_PLAYLISTS} WHERE p.user_id = ? AND p.is_meta = 0 AND p.platform = COALESCE(?, p.platform)
                  AND ${matches('p.name')}
                  ORDER BY fold(p.name), p.id`)
        .all(userId, platform, ...terms)
        .map(formatPlaylist);

    const rows = db
        .prepare(`
            SELECT t.*, p.external_id AS playlist_external_id, p.name AS playlist_name
            FROM playlists p
            JOIN playlist_tracks pt ON pt.playlist_id = p.id
            JOIN tracks t ON t.id = pt.track_id
            WHERE p.user_id = ? AND p.is_meta = 0 AND p.platform = COALESCE(?, p.platform)
              AND ${matches("t.title || ' ' || t.artist")}
            ORDER BY fold(t.title), t.id, fold(p.name)
        `)
        .all(userId, platform, ...terms);

    const byTrack = new Map();
    for (const row of rows) {
        if (!byTrack.has(row.id)) {
            const { position, addedAt, ...track } = formatTrack(row);
            byTrack.set(row.id, { ...track, playlists: [] });
        }
        byTrack.get(row.id).playlists.push({ id: row.playlist_external_id, name: row.playlist_name });
    }

    return {
        playlists,
        tracks: [...byTrack.values()].slice(0, MAX_TRACK_RESULTS),
        totalTracks: byTrack.size
    };
}

/**
 * Delete tracks no playlist (meta-playlists included) references anymore.
 * @returns {number} deleted rows
 */
function deleteOrphanTracks(platform) {
    return db
        .prepare(`
            DELETE FROM tracks
            WHERE platform = ? AND NOT EXISTS (SELECT 1 FROM playlist_tracks pt WHERE pt.track_id = tracks.id)
              AND NOT EXISTS (SELECT 1 FROM meta_playlist_tracks m
                              WHERE m.platform = tracks.platform AND m.external_id = tracks.external_id)
        `)
        .run(platform).changes;
}

/** @returns {string|null} ISO date of the last full sync of this platform for the user */
function getLastSync(userId, platform) {
    const row = db
        .prepare('SELECT last_synced_at FROM platform_syncs WHERE user_id = ? AND platform = ?')
        .get(userId, platform);
    return row ? row.last_synced_at : null;
}

module.exports = {
    listRows,
    listPlaylists,
    findRow,
    findPlaylist,
    syncPlaylists,
    replacePlaylistTracks,
    getPlaylistTracks,
    search,
    deleteOrphanTracks,
    getLastSync,
    formatPlaylist,
    formatTrack,
    searchTerms,
    MAX_TRACK_RESULTS
};
