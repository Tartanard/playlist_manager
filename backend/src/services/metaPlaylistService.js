const model = require('../models/metaPlaylistModel');
const library = require('./soundcloudLibrary');
const localFiles = require('./localFiles');
const playlistModel = require('../models/playlistModel');
const { syncPlaylistTracks } = require('./spotifySyncService');
const follow = require('./setFollowService');

const SOUNDCLOUD = 'soundcloud';
const LOCAL = localFiles.PLATFORM;
const SOURCE_PLATFORMS = ['spotify', SOUNDCLOUD];
const TRACK_PLATFORMS = [...SOURCE_PLATFORMS, LOCAL];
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
const notASource = () => new MetaPlaylistError('This playlist is not a source of the set', 404, 'source_not_in_set');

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

const isText = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;

/**
 * [{platform, id}] of a request body: tracks, or source playlists. A file of the download folder
 * being added is given by its name, {platform: 'local', file}, and comes out as {platform, file}.
 */
function parseRefs(list, { field = 'tracks', max = MAX_TRACKS_PER_REQUEST, platforms = TRACK_PLATFORMS, adding = false } = {}) {
    const byFile = (r) => adding && r.platform === LOCAL;
    const valid = (r) => platforms.includes(r?.platform)
        && (byFile(r) ? isText(r.file, localFiles.MAX_NAME_LENGTH) : isText(r.id, MAX_ID_LENGTH));
    if (!Array.isArray(list) || list.length > max || !list.every(valid)) {
        const local = platforms.includes(LOCAL) && adding ? ", a downloaded file: {platform: 'local', file: <its name>}" : '';
        throw invalid(`${field} must be a list of at most ${max} {platform, id}`
            + ` (platform: ${platforms.join(' or ')}${local})`);
    }
    return list.map((r) => (byFile(r) ? { platform: r.platform, file: r.file } : { platform: r.platform, id: r.id }));
}

const parseSources = (sources) =>
    parseRefs(sources, { field: 'sources', max: MAX_SOURCES_PER_REQUEST, platforms: SOURCE_PLATFORMS });

/** Tracks being added: the downloaded files given by their name are read, to get their id */
async function identifyFiles(refs) {
    const identified = [];
    for (const ref of refs) { // one at a time: a file is read whole
        identified.push(ref.platform === LOCAL ? await localFiles.identify(ref.file) : ref);
    }
    return identified;
}

const soundcloudIds = (refs) => refs.filter((r) => r.platform === SOUNDCLOUD).map((r) => r.id);

async function readMemory(userId, refs) {
    const ids = soundcloudIds(refs);
    return ids.length ? library.lookup(userId, ids) : { tracks: new Map(), loading: false };
}

const findTrack = (userId, memory, { platform, id }) => (platform === SOUNDCLOUD
    ? memory.tracks.get(id) ?? null
    : model.findStoredTrack(userId, platform, id));

/** Refuse the whole request if one platform track is unknown to this user (files: see identifyFiles) */
async function assertKnown(userId, tracks) {
    const refs = tracks.filter((r) => r.platform !== LOCAL);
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
 * @returns {Promise<Array<{platform: string, id: string, trackIds: string[]}>>} each source with
 *   its track ids (may contain duplicates)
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
    return sources.map(({ platform, id }) => ({
        platform,
        id,
        trackIds: platform === SOUNDCLOUD
            ? soundcloudTracks.get(id).map((t) => t.id)
            : playlistModel.getPlaylistTracks(spotifySource(userId, id).id).map((t) => t.id)
    }));
}

/** The tracks of the sources read, in order */
const tracksOf = (read) => read.flatMap(({ platform, trackIds }) => trackIds.map((id) => ({ platform, id })));

/** body: { name, description?, sources?, tracks? }. The tracks of the sources come first. */
async function create(userId, body) {
    const details = parseDetails(body);
    const parsed = parseRefs(body.tracks ?? [], { adding: true });
    const sources = parseSources(body.sources ?? []);
    await assertKnown(userId, parsed);
    const refs = await identifyFiles(parsed);
    const read = await readSources(userId, sources);
    return model.find(userId, model.create(userId, details, [...tracksOf(read), ...refs], read));
}

/** Append the tracks of other playlists, which become sources of the set. body: { sources } */
async function addSources(userId, playlistId, body) {
    get(userId, playlistId);
    const sources = parseSources(body?.sources);
    if (!sources.length) throw invalid('sources is empty');
    const read = await readSources(userId, sources);
    get(userId, playlistId); // it may have been deleted while the sources were read
    const result = model.addFromSources(Number(playlistId), read, tracksOf(read));
    return { playlist: model.find(userId, playlistId), ...result };
}

/**
 * Follow the source playlists, or stop. Following starts with an update, so that the tracks added to
 * the sources since the set was made come in now. body: { followSources }
 * @returns {{playlist, added: number, marked: number}}
 */
function setFollow(userId, playlistId, body) {
    get(userId, playlistId);
    if (typeof body?.followSources !== 'boolean') throw invalid('followSources must be true or false');
    model.setFollow(Number(playlistId), body.followSources);
    const { added, marked } = body.followSources ? follow.updateSet(userId, Number(playlistId)) : { added: 0, marked: 0 };
    return { playlist: get(userId, playlistId), added, marked };
}

/** Forget a source playlist: the set keeps its tracks, but no longer follows it */
function removeSource(userId, playlistId, source) {
    get(userId, playlistId);
    if (!model.removeSource(Number(playlistId), source)) throw notASource();
    return get(userId, playlistId);
}

async function addTracks(userId, playlistId, body) {
    get(userId, playlistId);
    const parsed = parseRefs(body?.tracks, { adding: true });
    if (!parsed.length) throw invalid('tracks is empty');
    await assertKnown(userId, parsed);
    const refs = await identifyFiles(parsed);
    get(userId, playlistId); // it may have been deleted while SoundCloud or the files were read
    const result = model.addTracks(Number(playlistId), refs);
    return { playlist: model.find(userId, playlistId), ...result };
}

const EMPTY_TRACK = {
    title: null, artist: null, album: null, durationMs: null, imageUrl: null, externalUrl: null, isrc: null
};

/**
 * The playlist and its tracks. A track whose content cannot be read any more (SoundCloud link
 * removed, track deleted...) is kept, with available: false and no title. A downloaded file
 * (platform 'local') also has its file name; when it is not found, it keeps its last known name.
 * A platform track has `download`: its file downloaded from YouTube, or null.
 */
async function detail(userId, playlistId) {
    const playlist = get(userId, playlistId);
    const refs = model.listRefs(Number(playlistId));
    const memory = await readMemory(userId, refs);
    const links = localFiles.linksOf(refs);
    const files = await localFiles.locate([
        ...refs.filter((r) => r.platform === LOCAL).map((r) => r.id),
        ...[...links.values()].map((l) => l.hash)
    ]);
    const tracks = refs.map((ref) => {
        if (ref.platform === LOCAL) {
            const { name, found, videoId } = files.get(ref.id);
            return { ...EMPTY_TRACK, ...localFiles.describe(name, videoId), ...ref, available: found };
        }
        const found = findTrack(userId, memory, ref);
        const link = links.get(`${ref.platform}:${ref.id}`);
        const file = link && files.get(link.hash);
        return {
            ...EMPTY_TRACK,
            ...found,
            ...ref,
            available: Boolean(found),
            // its audio, downloaded from YouTube
            download: link
                ? { fileName: file.name, available: file.found, youtubeUrl: localFiles.youtubeUrl(link.videoId) }
                : null
        };
    });
    return { playlist, sources: follow.describeSources(userId, Number(playlistId)), tracks, soundcloudLoading: memory.loading };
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
    list: model.list, get, create, addTracks, addSources, setFollow, removeSource, detail, update, remove, removeTrack,
    moveTrack,
    MetaPlaylistError
};
