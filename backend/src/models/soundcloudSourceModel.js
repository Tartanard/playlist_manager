const db = require('../config/database');

/** The SoundCloud links typed by a user: one profile at most, any number of playlists. */

function list(userId) {
    return db.prepare('SELECT kind, url, external_id FROM soundcloud_sources WHERE user_id = ? ORDER BY id').all(userId);
}

const setProfile = db.transaction((userId, url) => {
    removeProfile(userId);
    db.prepare("INSERT INTO soundcloud_sources (user_id, kind, url) VALUES (?, 'profile', ?)").run(userId, url);
});

function removeProfile(userId) {
    db.prepare("DELETE FROM soundcloud_sources WHERE user_id = ? AND kind = 'profile'").run(userId);
}

/** One link per playlist: a new link (e.g. a secret one) replaces the previous one */
const addPlaylist = db.transaction((userId, url, externalId) => {
    removePlaylist(userId, externalId);
    db.prepare(`
        INSERT INTO soundcloud_sources (user_id, kind, url, external_id) VALUES (?, 'playlist', ?, ?)
        ON CONFLICT(user_id, url) DO UPDATE SET external_id = excluded.external_id
    `).run(userId, url, externalId);
});

/** @returns {boolean} true if there was a link for this playlist */
function removePlaylist(userId, externalId) {
    return db
        .prepare("DELETE FROM soundcloud_sources WHERE user_id = ? AND kind = 'playlist' AND external_id = ?")
        .run(userId, externalId).changes > 0;
}

function userIds() {
    return db.prepare('SELECT DISTINCT user_id FROM soundcloud_sources').all().map((r) => r.user_id);
}

module.exports = { list, setProfile, removeProfile, addPlaylist, removePlaylist, userIds };
