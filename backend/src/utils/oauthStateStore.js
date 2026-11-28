/**
 * In-memory store for pending OAuth authorizations.
 *
 * Maps `state` -> { codeVerifier, createdAt }. Entries are single-use and
 * expire after TTL_MS. Being in-memory, pending logins are lost on a server
 * restart (the user just has to click "Connect" again). Move to Redis/DB if the
 * backend is ever run with several instances.
 */

const TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ENTRIES = 1000; // protects against memory exhaustion via /login spam

const store = new Map();

function purgeExpired(now = Date.now()) {
    for (const [state, entry] of store) {
        if (now - entry.createdAt > TTL_MS) store.delete(state);
    }
}

/**
 * Remember a pending authorization.
 */
function save(state, codeVerifier) {
    const now = Date.now();
    purgeExpired(now);

    if (store.size >= MAX_ENTRIES) {
        // Drop the oldest entry (Map preserves insertion order)
        store.delete(store.keys().next().value);
    }

    store.set(state, { codeVerifier, createdAt: now });
}

/**
 * Retrieve AND delete the code_verifier for a state (single use).
 * @returns {string|null} code_verifier, or null if unknown / expired
 */
function consume(state) {
    if (typeof state !== 'string') return null;

    const entry = store.get(state);
    if (!entry) return null;

    store.delete(state);

    if (Date.now() - entry.createdAt > TTL_MS) return null;
    return entry.codeVerifier;
}

function clear() {
    store.clear();
}

function size() {
    return store.size;
}

module.exports = { save, consume, clear, size, TTL_MS };
