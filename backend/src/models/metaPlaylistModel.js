const db = require('../config/database');
const { formatTrack } = require('./playlistModel');

/**
 * Meta-playlists: rows of `playlists` with is_meta = 1 (public id = playlists.id), whose tracks
 * are references {platform, id} in `meta_playlist_tracks`, in `position` order.
 */

const SELECT_META = `
    SELECT p.*, (SELECT COUNT(*) FROM meta_playlist_tracks m WHERE m.playlist_id = p.id) AS meta_track_count
    FROM playlists p
    WHERE p.is_meta = 1 AND p.user_id = ?
`;

function format(row) {
    return {
        id: String(row.id),
        platform: 'meta',
        name: row.name,
        description: row.description,
        trackCount: row.meta_track_count,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

/** Most recently modified first */
function list(userId) {
    return db.prepare(`${SELECT_META} ORDER BY p.updated_at DESC, p.id DESC`).all(userId).map(format);
}

/** @returns {Object|null} only if the meta-playlist belongs to the user */
function find(userId, id) {
    const row = db.prepare(`${SELECT_META} AND p.id = ?`).get(userId, id);
    return row ? format(row) : null;
}

const touch = (playlistId) =>
    db.prepare('UPDATE playlists SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(playlistId);

/**
 * Append tracks, in the given order. A track already in the playlist keeps its place.
 * @param {Array<{platform: string, id: string}>} refs
 * @returns {{added: number, duplicates: number}}
 */
const addTracks = db.transaction((playlistId, refs) => {
    let { next } = db
        .prepare('SELECT COALESCE(MAX(position) + 1, 0) AS next FROM meta_playlist_tracks WHERE playlist_id = ?')
        .get(playlistId);
    const insert = db.prepare(`
        INSERT INTO meta_playlist_tracks (playlist_id, platform, external_id, position) VALUES (?, ?, ?, ?)
        ON CONFLICT(playlist_id, platform, external_id) DO NOTHING
    `);
    let added = 0;
    for (const { platform, id } of refs) {
        if (insert.run(playlistId, platform, id, next).changes) {
            next += 1;
            added += 1;
        }
    }
    if (added) touch(playlistId);
    return { added, duplicates: refs.length - added };
});

/** Create a meta-playlist and its first tracks (single transaction) -> its id */
const create = db.transaction((userId, { name, description }, refs) => {
    const { lastInsertRowid } = db
        .prepare("INSERT INTO playlists (user_id, platform, name, description, is_meta) VALUES (?, 'meta', ?, ?, 1)")
        .run(userId, name, description);
    const id = Number(lastInsertRowid);
    addTracks(id, refs);
    return id;
});

/** Track references of a meta-playlist, in order */
function listRefs(playlistId) {
    return db
        .prepare(`SELECT platform, external_id AS id, position, added_at AS addedAt
                  FROM meta_playlist_tracks WHERE playlist_id = ? ORDER BY position, id`)
        .all(playlistId);
}

function update(playlistId, { name, description }) {
    db.prepare('UPDATE playlists SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(name, description, playlistId);
}

/** Its track references go with it (ON DELETE CASCADE) */
function remove(playlistId) {
    db.prepare('DELETE FROM playlists WHERE id = ? AND is_meta = 1').run(playlistId);
}

const indexOf = (refs, { platform, id }) => refs.findIndex((r) => r.platform === platform && r.id === id);

/** Write positions 0..n-1 in the order of the given references */
function renumber(playlistId, refs) {
    const set = db.prepare(`UPDATE meta_playlist_tracks SET position = ?
                            WHERE playlist_id = ? AND platform = ? AND external_id = ?`);
    refs.forEach((ref, position) => {
        if (ref.position !== position) set.run(position, playlistId, ref.platform, ref.id);
    });
    touch(playlistId);
}

/** @returns {boolean} false if the track is not in the playlist */
const removeTrack = db.transaction((playlistId, ref) => {
    const refs = listRefs(playlistId);
    const index = indexOf(refs, ref);
    if (index < 0) return false;
    db.prepare('DELETE FROM meta_playlist_tracks WHERE playlist_id = ? AND platform = ? AND external_id = ?')
        .run(playlistId, ref.platform, ref.id);
    refs.splice(index, 1);
    renumber(playlistId, refs);
    return true;
});

/**
 * Move one track to a position (0 = first), the others keeping their order.
 * @returns {boolean} false if the track is not in the playlist
 */
const moveTrack = db.transaction((playlistId, ref, position) => {
    const refs = listRefs(playlistId);
    const index = indexOf(refs, ref);
    if (index < 0) return false;
    refs.splice(position, 0, ...refs.splice(index, 1));
    renumber(playlistId, refs);
    return true;
});

/**
 * A stored track, only if the user can see it: in one of their playlists, or already in one of
 * their meta-playlists (`tracks` is shared between users).
 * @returns {Object|null}
 */
function findStoredTrack(userId, platform, externalId) {
    const row = db
        .prepare(`
            SELECT t.* FROM tracks t
            WHERE t.platform = @platform AND t.external_id = @externalId AND (
                EXISTS (SELECT 1 FROM playlist_tracks pt JOIN playlists p ON p.id = pt.playlist_id
                        WHERE pt.track_id = t.id AND p.user_id = @userId)
                OR EXISTS (SELECT 1 FROM meta_playlist_tracks m JOIN playlists p ON p.id = m.playlist_id
                           WHERE m.platform = t.platform AND m.external_id = t.external_id AND p.user_id = @userId)
            )
        `)
        .get({ userId, platform, externalId });
    if (!row) return null;
    const { position, addedAt, ...track } = formatTrack(row);
    return track;
}

module.exports = {
    list, find, create, addTracks, update, remove, removeTrack, moveTrack, listRefs, findStoredTrack
};
