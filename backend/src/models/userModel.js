const db = require('../config/database');
const { encrypt, decrypt } = require('../utils/encryption');

/**
 * Create a user.
 * @returns {number} the new user id
 */
function createUser(email, username) {
    const result = db
        .prepare('INSERT INTO users (email, username) VALUES (?, ?)')
        .run(email, username || null);
    return Number(result.lastInsertRowid);
}

function findUserByEmail(email) {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
}

function findUserById(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

/**
 * Find the account of a Spotify user, or create it.
 *  1. by Spotify id
 *  2. otherwise an older account with the same email and no Spotify id yet: it is linked
 *     (an account already linked to another Spotify id is never taken over)
 *  3. otherwise a new account
 * Email and username follow Spotify. An email already held by another account is not copied.
 *
 * @param {{spotifyId: string, email: string, username?: string|null}} profile
 * @returns {{ id: number, email: string|null, username: string|null, created: boolean }}
 */
const findOrCreateSpotifyUser = db.transaction(({ spotifyId, email, username }) => {
    if (!spotifyId) throw new Error('findOrCreateSpotifyUser: spotifyId is required');

    const holder = findUserByEmail(email);
    let user = db.prepare('SELECT * FROM users WHERE spotify_id = ?').get(spotifyId);
    if (!user && holder && !holder.spotify_id) user = holder;

    const emailIsFree = !holder || holder.id === user?.id;

    if (!user) {
        const id = createUser(emailIsFree ? email : null, username);
        db.prepare('UPDATE users SET spotify_id = ? WHERE id = ?').run(spotifyId, id);
        return { ...findUserById(id), created: true };
    }

    db.prepare(`
        UPDATE users SET spotify_id = ?, email = ?, username = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(spotifyId, emailIsFree ? email : user.email, username || user.username, user.id);
    return { ...findUserById(user.id), created: false };
});

/**
 * Encrypt and store the OAuth tokens of a user for a platform (upsert).
 *
 * @param {number} userId
 * @param {string} platform - e.g. 'spotify'
 * @param {{accessToken: string, refreshToken?: string, expiresIn?: number, scope?: string}} tokens
 *   If refreshToken is omitted (Spotify does not always send a new one on
 *   refresh) the previously stored refresh token is kept.
 */
function saveTokens(userId, platform, tokens) {
    const { accessToken, refreshToken, expiresIn, scope } = tokens;

    if (!accessToken) throw new Error('saveTokens: accessToken is required');

    const expiresAt = expiresIn
        ? new Date(Date.now() + expiresIn * 1000).toISOString()
        : null;

    const existing = db
        .prepare('SELECT refresh_token, scope FROM oauth_tokens WHERE user_id = ? AND platform = ?')
        .get(userId, platform);

    const encryptedRefresh = refreshToken
        ? encrypt(refreshToken)
        : existing
            ? existing.refresh_token
            : null;

    db.prepare(`
        INSERT INTO oauth_tokens (user_id, platform, access_token, refresh_token, expires_at, scope)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, platform) DO UPDATE SET
            access_token = excluded.access_token,
            refresh_token = excluded.refresh_token,
            expires_at = excluded.expires_at,
            scope = excluded.scope,
            updated_at = CURRENT_TIMESTAMP
    `).run(
        userId,
        platform,
        encrypt(accessToken),
        encryptedRefresh,
        expiresAt,
        scope || (existing && existing.scope) || null
    );
}

/**
 * Read and decrypt the tokens of a user for a platform.
 * @returns {{accessToken: string, refreshToken: string|null, expiresAt: string|null,
 *            scope: string|null, expired: boolean}|null}
 */
function getTokens(userId, platform) {
    const row = db
        .prepare('SELECT * FROM oauth_tokens WHERE user_id = ? AND platform = ?')
        .get(userId, platform);

    if (!row) return null;

    return {
        accessToken: decrypt(row.access_token),
        refreshToken: decrypt(row.refresh_token),
        expiresAt: row.expires_at,
        scope: row.scope,
        expired: row.expires_at ? new Date(row.expires_at).getTime() <= Date.now() : false
    };
}

/**
 * Delete the tokens of a user for a platform.
 * @returns {boolean} true if something was deleted
 */
function deleteTokens(userId, platform) {
    const result = db
        .prepare('DELETE FROM oauth_tokens WHERE user_id = ? AND platform = ?')
        .run(userId, platform);
    return result.changes > 0;
}

module.exports = {
    createUser,
    findUserByEmail,
    findUserById,
    findOrCreateSpotifyUser,
    saveTokens,
    getTokens,
    deleteTokens
};
