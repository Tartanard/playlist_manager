const { jsonResponse } = require('./fetchMock');

const API = 'https://api.spotify.com/v1';

/** Spotify playlist object as returned by /me/playlists (2026 shape: `items.total`) */
function playlist(id, { owner = 'sp-me', total = 0, snapshot = 'snap-1', collaborative = false, name } = {}) {
    return {
        id,
        name: name || `Playlist ${id}`,
        description: '',
        images: [{ url: `https://img/${id}.jpg` }],
        owner: { id: owner, display_name: owner === 'sp-me' ? 'Me' : `User ${owner}` },
        collaborative,
        snapshot_id: snapshot,
        items: { total },
        external_urls: { spotify: `https://open.spotify.com/playlist/${id}` }
    };
}

/** Element of /playlists/{id}/items (2026 shape: `item`) */
function trackItem(id, { isrc = `ISRC${id}`, name, legacy = false } = {}) {
    const t = {
        id,
        type: 'track',
        name: name || `Track ${id}`,
        artists: [{ name: 'Artist A' }, { name: 'Artist B' }],
        album: { name: 'Album', images: [{ url: 'big' }, { url: 'medium' }, { url: 'small' }] },
        duration_ms: 200000,
        external_urls: { spotify: `https://open.spotify.com/track/${id}` },
        external_ids: isrc ? { isrc } : {},
        is_local: false
    };
    return legacy ? { added_at: '2026-01-01T00:00:00Z', track: t } : { added_at: '2026-01-01T00:00:00Z', item: t };
}

function paged(url, all) {
    const u = new URL(url);
    const limit = Number(u.searchParams.get('limit') || 20);
    const offset = Number(u.searchParams.get('offset') || 0);
    let next = null;
    if (offset + limit < all.length) {
        u.searchParams.set('offset', String(offset + limit));
        next = u.toString();
    }
    return jsonResponse({ items: all.slice(offset, offset + limit), total: all.length, limit, offset, next });
}

/**
 * Programmable fake of the Spotify Web API, to plug into global.fetch.
 *   state.playlists: Spotify playlist objects
 *   state.items[playlistId]: array of item entries, or a number (HTTP status to answer)
 *   state.queue: responses served first, whatever the URL (e.g. a 429)
 *   state.tokenResponse: response of the token endpoint (refresh)
 */
function createFakeSpotify() {
    const state = {
        me: 'sp-me',
        playlists: [],
        items: {},
        queue: [],
        tokenResponse: () =>
            jsonResponse({ access_token: 'NEW-ACCESS', expires_in: 3600, scope: 'playlist-read-private' }),
        calls: []
    };

    const fetch = jest.fn(async (url) => {
        url = String(url);
        state.calls.push(url);

        if (state.queue.length) return state.queue.shift()(url);

        if (url === 'https://accounts.spotify.com/api/token') return state.tokenResponse();
        if (url === `${API}/me`) return jsonResponse({ id: state.me, display_name: 'Me' });
        if (url.startsWith(`${API}/me/playlists`)) return paged(url, state.playlists);

        const m = url.match(/^https:\/\/api\.spotify\.com\/v1\/playlists\/([^/]+)\/items/);
        if (m) {
            const content = state.items[decodeURIComponent(m[1])];
            if (typeof content === 'number') {
                return jsonResponse({ error: { status: content, message: 'Forbidden' } }, content);
            }
            return paged(url, content || []);
        }

        throw new Error(`Unexpected fetch ${url}`);
    });

    const itemCalls = (id) => state.calls.filter((u) => u.includes(`/playlists/${id}/items`)).length;

    return { state, fetch, itemCalls };
}

module.exports = { createFakeSpotify, playlist, trackItem, jsonResponse };
