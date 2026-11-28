const model = require('../models/metaPlaylistModel');
const library = require('./soundcloudLibrary');

const SOUNDCLOUD = 'soundcloud';
const PLATFORMS = ['spotify', SOUNDCLOUD];
const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_ID_LENGTH = 100;
const MAX_TRACKS_PER_REQUEST = 500;

class MetaPlaylistError extends Error {
    constructor(message, status, code) {
        super(message);
        this.name = 'MetaPlaylistError';
        this.status = status;
        this.code = code;
    }
}

const invalid = (message) => new MetaPlaylistError(message, 400, 'invalid_body');
const notFound = () => new MetaPlaylistError('Meta-playlist not found', 404, 'playlist_not_found');

function parseDetails({ name, description } = {}) {
    if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_NAME_LENGTH) {
        throw invalid(`name is required (at most ${MAX_NAME_LENGTH} characters)`);
    }
    if (description !== undefined && description !== null
        && (typeof description !== 'string' || description.length > MAX_DESCRIPTION_LENGTH)) {
        throw invalid(`description must be a text of at most ${MAX_DESCRIPTION_LENGTH} characters`);
    }
    return { name: name.trim(), description: description?.trim() || null };
}

/** [{platform, id}] of a request body */
function parseRefs(tracks) {
    const valid = (t) => PLATFORMS.includes(t?.platform)
        && typeof t.id === 'string' && t.id.length > 0 && t.id.length <= MAX_ID_LENGTH;
    if (!Array.isArray(tracks) || tracks.length > MAX_TRACKS_PER_REQUEST || !tracks.every(valid)) {
        throw invalid(`tracks must be a list of at most ${MAX_TRACKS_PER_REQUEST} {platform, id}`
            + ` (platform: ${PLATFORMS.join(' or ')})`);
    }
    return tracks.map(({ platform, id }) => ({ platform, id }));
}

const soundcloudIds = (refs) => refs.filter((r) => r.platform === SOUNDCLOUD).map((r) => r.id);

async function readMemory(userId, refs) {
    const ids = soundcloudIds(refs);
    return ids.length ? library.lookup(userId, ids) : { tracks: new Map(), loading: false };
}

const findTrack = (userId, memory, { platform, id }) => (platform === SOUNDCLOUD
    ? memory.tracks.get(id) ?? null
    : model.findStoredTrack(userId, platform, id));

/** Refuse the whole request if one track is unknown to this user */
async function assertKnown(userId, refs) {
    const memory = await readMemory(userId, refs);
    const unknown = refs.filter((ref) => !findTrack(userId, memory, ref));
    if (!unknown.length) return;
    if (memory.loading && unknown.some((r) => r.platform === SOUNDCLOUD)) {
        throw new MetaPlaylistError('SoundCloud is still loading. Please try again in a moment.',
            409, 'soundcloud_loading');
    }
    const names = unknown.slice(0, 5).map((r) => `${r.platform}:${r.id}`).join(', ');
    throw new MetaPlaylistError(`Unknown track(s): ${names}`, 404, 'track_not_found');
}

async function create(userId, body) {
    const details = parseDetails(body);
    const refs = parseRefs(body.tracks ?? []);
    await assertKnown(userId, refs);
    return model.find(userId, model.create(userId, details, refs));
}

async function addTracks(userId, playlistId, body) {
    if (!model.find(userId, playlistId)) throw notFound();
    const refs = parseRefs(body?.tracks);
    if (!refs.length) throw invalid('tracks is empty');
    await assertKnown(userId, refs);
    const result = model.addTracks(Number(playlistId), refs);
    return { playlist: model.find(userId, playlistId), ...result };
}

/**
 * The playlist and its tracks. A track whose content cannot be read any more (SoundCloud link
 * removed, track deleted...) is kept, with available: false and no title.
 */
async function detail(userId, playlistId) {
    const playlist = model.find(userId, playlistId);
    if (!playlist) throw notFound();
    const refs = model.listRefs(Number(playlistId));
    const memory = await readMemory(userId, refs);
    const tracks = refs.map((ref) => {
        const found = findTrack(userId, memory, ref);
        return {
            title: null, artist: null, album: null, durationMs: null,
            imageUrl: null, externalUrl: null, isrc: null,
            ...found,
            ...ref,
            available: Boolean(found)
        };
    });
    return { playlist, tracks, soundcloudLoading: memory.loading };
}

module.exports = { list: model.list, create, addTracks, detail, MetaPlaylistError };
