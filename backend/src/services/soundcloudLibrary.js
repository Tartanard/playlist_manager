const soundcloud = require('./soundcloudService');
const sources = require('../models/soundcloudSourceModel');
const { fold } = require('../utils/text');
const logger = require('../utils/logger');

const { SoundCloudError } = soundcloud;

/**
 * SoundCloud content of each user, IN MEMORY ONLY: it is read again from the stored links
 * after every restart (SoundCloud's terms forbid keeping it).
 *
 * Loading has two steps: the list of playlists (callers wait for it), then the tracks of each
 * playlist, one at a time in the background.
 */

const states = new Map(); // userId -> { profile, entries: Map<id, entry>, loadedAt, loading, error }
const listings = new Map(); // userId -> Promise of the list being loaded

const LIKES_ID = 'likes'; // real SoundCloud ids are numbers
const notFound = () => new SoundCloudError('Playlist not found', 404, 'playlist_not_found');

function newEntry(playlist, extra = {}) {
    return {
        ...playlist,
        tracks: [],
        accessible: null, // null: tracks not read yet
        removable: false, // true: added by its own link
        inProfile: false,
        fresh: false,
        tracksLoadedAt: null,
        pending: null,
        likesOf: null, // SoundCloud user id, for the entry listing the liked tracks
        ...extra
    };
}

function uniqueTracks(tracks) {
    return [...new Map(tracks.map((t) => [t.externalId, t])).values()];
}

function applyContent(entry, content) {
    if (!content.accessible) {
        // a read without track list never replaces tracks already in memory
        if (entry.accessible) {
            throw new SoundCloudError('SoundCloud did not return the tracks. Please try again later.',
                502, 'soundcloud_unavailable');
        }
        entry.accessible = false;
    } else {
        const { externalId, ...description } = content.playlist;
        Object.assign(entry, description, {
            // keep the link and cover given by the profile when the playlist read has none
            externalUrl: entry.externalUrl || description.externalUrl,
            imageUrl: description.imageUrl || entry.imageUrl,
            tracks: uniqueTracks(content.tracks),
            accessible: true
        });
    }
    entry.fresh = true;
    entry.tracksLoadedAt = new Date().toISOString();
}

/** The liked tracks of a profile, shown as a playlist */
function applyLikes(entry, tracks) {
    entry.tracks = uniqueTracks(tracks);
    entry.trackCount = entry.tracks.length;
    entry.imageUrl = entry.tracks[0]?.imageUrl ?? null;
    entry.accessible = true;
    entry.fresh = true;
    entry.tracksLoadedAt = new Date().toISOString();
}

function likesEntry(profileUrl, profile) {
    const entry = newEntry({
        externalId: LIKES_ID,
        name: 'SoundCloud likes',
        description: null,
        ownerName: profile.name,
        isOwner: true,
        externalUrl: `${profileUrl}/likes`
    }, { likesOf: profile.id });
    applyLikes(entry, profile.likes);
    return entry;
}

/** Read the tracks of one playlist (concurrent callers share the same read) */
function loadEntry(entry) {
    entry.pending ??= (async () => {
        if (entry.likesOf) return applyLikes(entry, await soundcloud.getLikes(entry.likesOf));
        const content = await soundcloud.getPlaylist(entry.externalUrl);
        if (content.playlist.externalId !== entry.externalId) {
            throw new SoundCloudError('This link now leads to a different playlist. Refresh SoundCloud.',
                409, 'soundcloud_changed');
        }
        applyContent(entry, content);
    })().finally(() => {
        entry.pending = null;
    });
    return entry.pending;
}

async function loadTracks(userId, state) {
    for (const entry of state.entries.values()) {
        if (states.get(userId) !== state) return; // replaced by a newer load
        if (entry.fresh) continue;
        try {
            await loadEntry(entry);
        } catch (error) {
            logger.warn(`[SoundCloud] Tracks of playlist ${entry.externalId} not loaded: ${error.message}`);
        }
    }
    state.loading = false;
}

async function build(userId) {
    const links = sources.list(userId);
    const previous = states.get(userId);
    const profileLink = links.find((l) => l.kind === 'profile');
    const state = { profile: null, entries: new Map(), loadedAt: new Date().toISOString(), loading: true, error: null };

    if (profileLink) {
        state.profile = { url: profileLink.url, name: null };
        try {
            const profile = await soundcloud.getProfile(profileLink.url);
            state.profile.name = profile.name;
            state.entries.set(LIKES_ID, likesEntry(profileLink.url, profile));
            for (const p of profile.playlists) state.entries.set(p.externalId, newEntry(p, { inProfile: true }));
        } catch (error) {
            // a failed refresh keeps what is in memory
            if (previous?.profile?.url === profileLink.url && !previous.error) throw error;
            state.error = error.message;
        }
    }

    for (const link of links.filter((l) => l.kind === 'playlist')) {
        const listed = state.entries.get(link.external_id);
        if (listed) {
            listed.removable = true;
            listed.externalUrl = link.url; // may be a secret link
            continue;
        }
        // Shown even if it cannot be read, so that its link can be removed
        const entry = newEntry({
            externalId: link.external_id,
            name: link.url.split('/')[5] || link.url,
            description: null,
            imageUrl: null,
            trackCount: 0,
            ownerName: null,
            isOwner: false,
            externalUrl: link.url
        }, { removable: true });
        state.entries.set(link.external_id, entry);
        try {
            const content = await soundcloud.getPlaylist(link.url);
            if (content.playlist.externalId !== link.external_id) throw new Error('different playlist');
            Object.assign(entry, content.playlist);
            applyContent(entry, content);
        } catch (error) {
            entry.accessible = false;
            logger.warn(`[SoundCloud] Linked playlist ${link.external_id} not loaded: ${error.message}`);
        }
    }

    // Show the tracks already known while they are read again
    for (const entry of state.entries.values()) {
        const old = previous?.entries.get(entry.externalId);
        if (!entry.fresh && old?.accessible) {
            Object.assign(entry, { tracks: old.tracks, accessible: true, tracksLoadedAt: old.tracksLoadedAt });
        }
    }

    states.set(userId, state);
    state.done = loadTracks(userId, state); // never rejects
    return state;
}

function load(userId) {
    if (!listings.has(userId)) {
        listings.set(userId, build(userId).finally(() => listings.delete(userId)));
    }
    return listings.get(userId);
}

/** A load that starts now: one already running may have read the links before they changed */
async function reload(userId) {
    await listings.get(userId)?.catch(() => {});
    return load(userId);
}

async function current(userId) {
    await listings.get(userId)?.catch(() => {});
    const state = states.get(userId);
    return state && !state.error ? state : load(userId);
}

/** Same shape as the playlists stored for the other platforms */
function formatPlaylist(entry) {
    return {
        id: entry.externalId,
        platform: 'soundcloud',
        name: entry.name,
        description: entry.description,
        imageUrl: entry.imageUrl,
        trackCount: entry.trackCount,
        storedTrackCount: entry.tracks.length,
        ownerName: entry.ownerName,
        isOwner: entry.isOwner ?? false,
        collaborative: false,
        accessible: entry.accessible,
        externalUrl: entry.externalUrl,
        lastSyncedAt: entry.tracksLoadedAt,
        tracksSyncedAt: entry.tracksLoadedAt,
        lastAddedAt: entry.likesOf ? (entry.tracks[0]?.addedAt ?? null) : null,
        removable: entry.removable
    };
}

function formatTrack({ externalId, position, addedAt, ...track }) {
    return { id: externalId, platform: 'soundcloud', ...track };
}

async function list(userId, refresh = false) {
    const state = refresh ? await reload(userId) : await current(userId);
    return {
        profile: state.profile,
        playlists: [...state.entries.values()].map(formatPlaylist),
        loading: state.loading,
        lastSyncedAt: state.loadedAt,
        error: state.error
    };
}

async function tracks(userId, id, refresh = false) {
    const entry = (await current(userId)).entries.get(id);
    if (!entry) throw notFound();
    if (refresh || entry.accessible === null) await loadEntry(entry);
    return {
        playlist: formatPlaylist(entry),
        tracks: entry.tracks.map((t) => ({ ...formatTrack(t), position: t.position, addedAt: t.addedAt }))
    };
}

async function setProfile(userId, url) {
    await soundcloud.getProfile(url); // refuse an unknown profile before storing it
    sources.setProfile(userId, url);
    await reload(userId);
}

async function removeProfile(userId) {
    sources.removeProfile(userId);
    await reload(userId);
}

async function addPlaylist(userId, url) {
    const content = await soundcloud.getPlaylist(url);
    const { externalId } = content.playlist;
    sources.addPlaylist(userId, url, externalId);

    const state = await current(userId);
    const entry = state.entries.get(externalId) ?? newEntry(content.playlist);
    entry.removable = true;
    entry.externalUrl = url;
    if (content.accessible || !entry.accessible) applyContent(entry, content);
    state.entries.set(externalId, entry);
    return formatPlaylist(entry);
}

function removePlaylist(userId, id) {
    if (!sources.removePlaylist(userId, id)) throw notFound();
    const state = states.get(userId);
    if (!state) return;
    const entry = state.entries.get(id);
    if (entry?.inProfile) entry.removable = false; // the profile still has it
    else state.entries.delete(id);
}

/**
 * Search what is in memory (never reads SoundCloud).
 * @param {string[]} terms - folded words, every one must appear
 */
function search(userId, terms) {
    const state = states.get(userId);
    if (!state || !terms.length) return { playlists: [], tracks: [] };
    const matches = (text) => {
        const folded = fold(text);
        return terms.every((term) => folded.includes(term));
    };

    const playlists = [];
    const found = new Map();
    for (const entry of state.entries.values()) {
        if (matches(entry.name)) playlists.push(formatPlaylist(entry));
        for (const t of entry.tracks) {
            if (!matches(`${t.title} ${t.artist}`)) continue;
            if (!found.has(t.externalId)) found.set(t.externalId, { ...formatTrack(t), playlists: [] });
            found.get(t.externalId).playlists.push({ id: entry.externalId, name: entry.name });
        }
    }
    return { playlists, tracks: [...found.values()] };
}

/**
 * Tracks held in memory, by id. Waits for a list being loaded, but never starts a read.
 * @param {string[]} ids
 * @returns {Promise<{tracks: Map<string, Object>, loading: boolean}>} loading: tracks are still
 *   being read, so a missing one may show up later
 */
async function lookup(userId, ids) {
    await listings.get(userId)?.catch(() => {});
    const state = states.get(userId);
    const wanted = new Set(ids);
    const tracks = new Map();
    for (const entry of state?.entries.values() ?? []) {
        for (const t of entry.tracks) {
            if (wanted.has(t.externalId)) tracks.set(t.externalId, formatTrack(t));
        }
    }
    return { tracks, loading: state?.loading ?? false };
}

/**
 * Wait until the tracks of every playlist were read (once the list is loaded).
 * @returns {Promise<{error: string|null, playlists: number, failed: number}|null>} null: nothing
 *   loaded for this user; failed: playlists whose tracks could not be read this time
 */
async function whenLoaded(userId) {
    await listings.get(userId)?.catch(() => {});
    let state = states.get(userId);
    while (state) {
        await state.done;
        if (states.get(userId) === state) break;
        state = states.get(userId); // replaced by a newer load meanwhile
    }
    if (!state) return null;
    const entries = [...state.entries.values()];
    return { error: state.error, playlists: entries.length, failed: entries.filter((e) => !e.fresh).length };
}

/**
 * A playlist as held in memory, without reading SoundCloud.
 * @returns {{name: string, accessible: boolean, trackIds: string[]}|null} null: unknown;
 *   accessible false: its tracks were never read, or could not be
 */
function peek(userId, id) {
    const entry = states.get(userId)?.entries.get(id);
    if (!entry) return null;
    return { name: entry.name, accessible: entry.accessible === true, trackIds: entry.tracks.map((t) => t.externalId) };
}

/**
 * At startup: read again the content of every stored link, without blocking the server.
 * @returns {number[]} the users whose links are being read
 */
function preload() {
    const userIds = sources.userIds();
    for (const userId of userIds) {
        load(userId).catch((error) => logger.warn(`[SoundCloud] Preload failed: ${error.message}`));
    }
    return userIds;
}

/** Forget everything in memory (a restart; used by the tests) */
function reset() {
    states.clear();
    listings.clear();
}

module.exports = {
    list, tracks, setProfile, removeProfile, addPlaylist, removePlaylist, search, lookup, peek, whenLoaded,
    reload, preload, reset
};
