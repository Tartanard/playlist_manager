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
        followSources: Boolean(row.follow_sources),
        sourcesSyncedAt: row.sources_synced_at ?? null,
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

/** Replace the track ids remembered for a source, and note when it was compared */
function writeSnapshot(sourceRowId, trackIds) {
    db.prepare('DELETE FROM meta_playlist_source_tracks WHERE source_id = ?').run(sourceRowId);
    const insert = db.prepare('INSERT OR IGNORE INTO meta_playlist_source_tracks (source_id, external_id) VALUES (?, ?)');
    for (const id of trackIds) insert.run(sourceRowId, id);
    db.prepare('UPDATE meta_playlist_sources SET synced_at = ? WHERE id = ?').run(new Date().toISOString(), sourceRowId);
}

/**
 * Remember the playlists a set is made from, with their tracks as read now. A source added again
 * keeps its place; what it holds now replaces what was remembered.
 * @param {Array<{platform: string, id: string, trackIds: string[]}>} sources
 */
function saveSources(playlistId, sources) {
    let { next } = db
        .prepare('SELECT COALESCE(MAX(position) + 1, 0) AS next FROM meta_playlist_sources WHERE playlist_id = ?')
        .get(playlistId);
    const find = db.prepare('SELECT id FROM meta_playlist_sources WHERE playlist_id = ? AND platform = ? AND external_id = ?');
    const insert = db.prepare('INSERT INTO meta_playlist_sources (playlist_id, platform, external_id, position) VALUES (?, ?, ?, ?)');
    for (const { platform, id, trackIds } of sources) {
        let row = find.get(playlistId, platform, id);
        if (!row) {
            row = { id: Number(insert.run(playlistId, platform, id, next).lastInsertRowid) };
            next += 1;
        }
        writeSnapshot(row.id, trackIds);
    }
}

/** Append the tracks read from source playlists, and remember the sources */
const addFromSources = db.transaction((playlistId, sources, refs) => {
    saveSources(playlistId, sources);
    return addTracks(playlistId, refs);
});

/** Create a meta-playlist and its first tracks (single transaction) -> its id.
 *  A new set follows its sources: it was just compared with them. */
const create = db.transaction((userId, { name, description }, refs, sources = []) => {
    const { lastInsertRowid } = db
        .prepare(`INSERT INTO playlists (user_id, platform, name, description, is_meta, follow_sources, sources_synced_at)
                  VALUES (?, 'meta', ?, ?, 1, 1, ?)`)
        .run(userId, name, description, new Date().toISOString());
    const id = Number(lastInsertRowid);
    saveSources(id, sources);
    addTracks(id, refs);
    return id;
});

/** Track references of a meta-playlist, in order. sourceRemoved: it left the sources it came from */
function listRefs(playlistId) {
    return db
        .prepare(`SELECT platform, external_id AS id, position, added_at AS addedAt, source_removed_at AS sourceRemovedAt
                  FROM meta_playlist_tracks WHERE playlist_id = ? ORDER BY position, id`)
        .all(playlistId)
        .map(({ sourceRemovedAt, ...ref }) => ({ ...ref, sourceRemoved: sourceRemovedAt !== null }));
}

/** The source playlists of a set, in the order they were added. rowId: to read their snapshot */
function listSources(playlistId) {
    return db
        .prepare(`SELECT id AS rowId, platform, external_id AS id, position, added_at AS addedAt, synced_at AS syncedAt
                  FROM meta_playlist_sources WHERE playlist_id = ? ORDER BY position, id`)
        .all(playlistId);
}

/** Track ids of a source at its last comparison */
function snapshotOf(sourceRowId) {
    return new Set(db.prepare('SELECT external_id FROM meta_playlist_source_tracks WHERE source_id = ?')
        .pluck().all(sourceRowId));
}

/** Forget a source (its tracks stay in the set). @returns {boolean} false if it was not a source */
function removeSource(playlistId, { platform, id }) {
    return db.prepare('DELETE FROM meta_playlist_sources WHERE playlist_id = ? AND platform = ? AND external_id = ?')
        .run(playlistId, platform, id).changes > 0;
}

function setFollow(playlistId, follow) {
    db.prepare('UPDATE playlists SET follow_sources = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(follow ? 1 : 0, playlistId);
}

/** Ids of the user's sets that follow their sources */
function listFollowed(userId) {
    return db.prepare('SELECT id FROM playlists WHERE is_meta = 1 AND follow_sources = 1 AND user_id = ? ORDER BY id')
        .pluck().all(userId);
}

/**
 * Bring a followed set up to date with its sources (single transaction).
 * @param {{add: Array, mark: Array, unmark: Array, snapshots: Array<{rowId: number, trackIds: string[]}>}} update
 *   add: references appended; mark / unmark: references flagged as gone from their sources, or no longer;
 *   snapshots: what each source read now holds
 * @returns {{added: number, marked: number}}
 */
const applySourceUpdate = db.transaction((playlistId, { add, mark, unmark, snapshots }) => {
    const { added } = addTracks(playlistId, add);
    const flag = db.prepare(`UPDATE meta_playlist_tracks SET source_removed_at = CURRENT_TIMESTAMP
                             WHERE playlist_id = ? AND platform = ? AND external_id = ? AND source_removed_at IS NULL`);
    const unflag = db.prepare(`UPDATE meta_playlist_tracks SET source_removed_at = NULL
                               WHERE playlist_id = ? AND platform = ? AND external_id = ?`);
    let marked = 0;
    for (const { platform, id } of mark) marked += flag.run(playlistId, platform, id).changes;
    for (const { platform, id } of unmark) unflag.run(playlistId, platform, id);
    for (const { rowId, trackIds } of snapshots) writeSnapshot(rowId, trackIds);
    // ISO with its time zone: shown to the user
    db.prepare('UPDATE playlists SET sources_synced_at = ? WHERE id = ?').run(new Date().toISOString(), playlistId);
    if (marked && !added) touch(playlistId);
    return { added, marked };
});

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
    list, find, create, addTracks, addFromSources, update, remove, removeTrack, moveTrack, listRefs, findStoredTrack,
    listSources, snapshotOf, removeSource, setFollow, listFollowed, applySourceUpdate
};
