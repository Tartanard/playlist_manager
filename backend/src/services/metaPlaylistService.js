const model = require('../models/metaPlaylistModel');
const library = require('./soundcloudLibrary');
const playlistModel = require('../models/playlistModel');
const { syncPlaylistTracks } = require('./spotifySyncService');

const SOUNDCLOUD = 'soundcloud';
const PLATFORMS = ['spotify', SOUNDCLOUD];
const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_ID_LENGTH = 100;
const MAX_TRACKS_PER_REQUEST = 500;
const MAX_SOURCES_PER_REQUEST = 20;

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
const notInPlaylist = () => new MetaPlaylistError('This track is not in the meta-playlist', 404, 'not_in_playlist');

/** The meta-playlist, only if it belongs to the user */
function get(userId, playlistId) {
    const playlist = model.find(userId, playlistId);
    if (!playlist) throw notFound();
    return playlist;
}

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

/** [{platform, id}] of a request body: tracks, or source playlists */
function parseRefs(list, field = 'tracks', max = MAX_TRACKS_PER_REQUEST) {
    const valid = (r) => PLATFORMS.includes(r?.platform)
        && typeof r.id === 'string' && r.id.length > 0 && r.id.length <= MAX_ID_LENGTH;
    if (!Array.isArray(list) || list.length > max || !list.every(valid)) {
        throw invalid(`${field} must be a list of at most ${max} {platform, id}`
            + ` (platform: ${PLATFORMS.join(' or ')})`);
    }
    return list.map(({ platform, id }) => ({ platform, id }));
}

const parseSources = (sources) => parseRefs(sources, 'sources', MAX_SOURCES_PER_REQUEST);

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

const sourceNotFound = () => new MetaPlaylistError('This playlist was not found in your library.',
    404, 'source_not_found');
const notAccessible = ({ name }, reason) => new MetaPlaylistError(`The tracks of “${name}” cannot be read. ${reason}`,
    409, 'source_not_accessible');

function spotifySource(userId, id) {
    const row = playlistModel.findRow(userId, 'spotify', id);
    if (!row) throw sourceNotFound();
    return row;
}

/**
 * The tracks of the user's playlists, source after source, each in its own order. A playlist never
 * read is read now. One unreadable source refuses them all.
 * @param {Array<{platform: string, id: string}>} sources - platform playlists
 * @returns {Promise<Array<{platform: string, id: string}>>} may contain duplicates
 */
async function readSources(userId, sources) {
    const soundcloudTracks = new Map(); // source id -> track refs

    // one at a time: gentler with the rate limits
    for (const { platform, id } of sources) {
        if (platform === SOUNDCLOUD) {
            const { playlist, tracks } = await library.tracks(userId, id);
            if (!playlist.accessible) throw notAccessible(playlist, 'Try “Refresh SoundCloud”.');
            soundcloudTracks.set(id, tracks.map((t) => ({ platform, id: t.id })));
        } else {
            const row = spotifySource(userId, id);
            const accessible = row.items_accessible ?? (await syncPlaylistTracks(userId, row)).accessible;
            if (!accessible) {
                throw notAccessible(row, 'Spotify only lets this app read playlists you own or collaborate on.');
            }
        }
    }

    // The Spotify cache is read once every source is loaded: a sync running meanwhile may have changed it
    return sources.flatMap(({ platform, id }) => (platform === SOUNDCLOUD
        ? soundcloudTracks.get(id)
        : playlistModel.getPlaylistTracks(spotifySource(userId, id).id).map((t) => ({ platform, id: t.id }))));
}

/** body: { name, description?, sources?, tracks? }. The tracks of the sources come first. */
async function create(userId, body) {
    const details = parseDetails(body);
    const refs = parseRefs(body.tracks ?? []);
    const sources = parseSources(body.sources ?? []);
    await assertKnown(userId, refs);
    const fromSources = await readSources(userId, sources);
    return model.find(userId, model.create(userId, details, [...fromSources, ...refs]));
}

/** Append the tracks of other playlists. body: { sources } */
async function addSources(userId, playlistId, body) {
    get(userId, playlistId);
    const sources = parseSources(body?.sources);
    if (!sources.length) throw invalid('sources is empty');
    const refs = await readSources(userId, sources);
    get(userId, playlistId); // it may have been deleted while the sources were read
    const result = model.addTracks(Number(playlistId), refs);
    return { playlist: model.find(userId, playlistId), ...result };
}

async function addTracks(userId, playlistId, body) {
    get(userId, playlistId);
    const refs = parseRefs(body?.tracks);
    if (!refs.length) throw invalid('tracks is empty');
    await assertKnown(userId, refs);
    get(userId, playlistId); // it may have been deleted while SoundCloud was loading
    const result = model.addTracks(Number(playlistId), refs);
    return { playlist: model.find(userId, playlistId), ...result };
}

/**
 * The playlist and its tracks. A track whose content cannot be read any more (SoundCloud link
 * removed, track deleted...) is kept, with available: false and no title.
 */
async function detail(userId, playlistId) {
    const playlist = get(userId, playlistId);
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

/** Replace the name and description */
function update(userId, playlistId, body) {
    get(userId, playlistId);
    model.update(Number(playlistId), parseDetails(body));
    return get(userId, playlistId);
}

function remove(userId, playlistId) {
    get(userId, playlistId);
    model.remove(Number(playlistId));
}

function removeTrack(userId, playlistId, ref) {
    get(userId, playlistId);
    if (!model.removeTrack(Number(playlistId), ref)) throw notInPlaylist();
    return get(userId, playlistId);
}

/** body: { platform, id, position } */
function moveTrack(userId, playlistId, body) {
    const { trackCount } = get(userId, playlistId);
    const [ref] = parseRefs([body]);
    const { position } = body;
    if (!Number.isInteger(position) || position < 0 || position >= Math.max(trackCount, 1)) {
        throw invalid('position must be between 0 and the number of tracks minus 1');
    }
    if (!model.moveTrack(Number(playlistId), ref, position)) throw notInPlaylist();
    return get(userId, playlistId);
}

module.exports = {
    list: model.list, create, addTracks, addSources, detail, update, remove, removeTrack, moveTrack, MetaPlaylistError
};
