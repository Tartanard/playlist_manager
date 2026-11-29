/**
 * Strict reading of a YouTube link. The result is a URL rebuilt from the validated ids only:
 * the string typed by the user is never passed on (it ends up on the yt-dlp command line).
 */
const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'];
const SHORT_HOST = 'youtu.be';
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LIST_ID = /^[A-Za-z0-9_-]{2,64}$/;
const MAX_URL_LENGTH = 2048;
const BASE = 'https://www.youtube.com';

/** { videoId, listId, isListPage } of a parsed URL, or null when the path is not one we accept */
function readParts(url) {
    const listId = url.searchParams.get('list');

    if (url.hostname === SHORT_HOST) {
        return { videoId: url.pathname.slice(1), listId, isListPage: false };
    }
    if (!HOSTS.includes(url.hostname)) return null;

    if (url.pathname === '/playlist') return { videoId: null, listId, isListPage: true };
    if (url.pathname === '/watch') return { videoId: url.searchParams.get('v'), listId, isListPage: false };

    const match = url.pathname.match(/^\/(?:shorts|live)\/([^/]+)$/);
    return match ? { videoId: match[1], listId, isListPage: false } : null;
}

/**
 * @param {unknown} input    the link typed by the user
 * @param {boolean} playlist the whole list was asked for
 * @returns {{ url: string, playlist: boolean } | null} null when the link is not accepted
 */
function parseYoutubeUrl(input, playlist = false) {
    if (typeof input !== 'string') return null;
    const raw = input.trim();
    // no space, control character or backslash: URL() would silently drop or rewrite them
    if (raw.length > MAX_URL_LENGTH || !/^https?:\/\//i.test(raw) || /[\s\u0000-\u001f\u007f\\]/.test(raw)) {
        return null;
    }

    let url;
    try {
        url = new URL(raw);
    } catch {
        return null;
    }
    if (url.username || url.password || url.port) return null;

    const parts = readParts(url);
    if (!parts) return null;
    const { videoId, listId, isListPage } = parts;

    if (isListPage) {
        return LIST_ID.test(listId ?? '') ? { url: `${BASE}/playlist?list=${listId}`, playlist: true } : null;
    }
    if (!VIDEO_ID.test(videoId ?? '')) return null;

    if (!playlist || !listId) return { url: `${BASE}/watch?v=${videoId}`, playlist: false };
    if (!LIST_ID.test(listId)) return null;
    // a "mix" (RD...) only exists next to a video: it has no playlist page
    return {
        url: listId.startsWith('RD') ? `${BASE}/watch?v=${videoId}&list=${listId}` : `${BASE}/playlist?list=${listId}`,
        playlist: true
    };
}

module.exports = { parseYoutubeUrl };
