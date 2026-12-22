const db = require('../config/database');

/**
 * The platform tracks YouTube has no matching video for, kept in the database so that a refresh does
 * not search them again, even after a restart. "Download from YouTube" (by hand) searches them again.
 * Shared by all users, like the downloaded files. Nothing of the track itself but its identifier.
 */

/** @param {{id, title, channel, durationSec, url}|null} closest - the nearest YouTube result */
function remember({ platform, id }, reason, closest) {
    db.prepare(`
        INSERT INTO track_not_found (platform, external_id, reason, closest) VALUES (?, ?, ?, ?)
        ON CONFLICT(platform, external_id) DO UPDATE
        SET reason = excluded.reason, closest = excluded.closest, searched_at = CURRENT_TIMESTAMP
    `).run(platform, id, reason, closest ? JSON.stringify(closest) : null);
}

function forget({ platform, id }) {
    db.prepare('DELETE FROM track_not_found WHERE platform = ? AND external_id = ?').run(platform, id);
}

/** @returns {Map<string, {reason: string, closest: object|null}>} key "platform:id" */
function among(refs) {
    const rows = db.prepare(`
        SELECT n.platform, n.external_id AS id, n.reason, n.closest
        FROM track_not_found n
        JOIN json_each(?) j ON j.value ->> '$.platform' = n.platform AND j.value ->> '$.id' = n.external_id
    `).all(JSON.stringify(refs.map(({ platform, id }) => ({ platform, id }))));
    return new Map(rows.map((r) => [`${r.platform}:${r.id}`,
        { reason: r.reason, closest: r.closest ? JSON.parse(r.closest) : null }]));
}

module.exports = { remember, forget, among };
