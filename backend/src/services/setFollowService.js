const model = require('../models/metaPlaylistModel');
const playlistModel = require('../models/playlistModel');
const library = require('./soundcloudLibrary');
const logger = require('../utils/logger');

/**
 * Sets that follow their source playlists (Sprint 16). Each source keeps a snapshot of its track
 * ids at the last comparison:
 *  - new tracks = in a source now, in no snapshot of the set: appended, in source order
 *  - a track removed from the set by hand stays in its snapshot, so it is never put back
 *  - a track that left its source, and is in no other source of the set, is marked (never removed)
 *  - a source that cannot be read now is skipped until the next time: nothing is marked because of it
 *
 * Everything read here is already in the database or in memory: run it after a sync.
 */

const SOUNDCLOUD = 'soundcloud';

/**
 * What a source holds now, from the Spotify cache or the SoundCloud memory (never calls a platform).
 * @returns {{name: string|null, trackIds: string[]|null}} trackIds null: cannot be read now
 */
function readSource(userId, { platform, id }) {
    if (platform === SOUNDCLOUD) {
        const entry = library.peek(userId, id);
        return { name: entry?.name ?? null, trackIds: entry?.accessible ? entry.trackIds : null };
    }
    const row = playlistModel.findRow(userId, platform, id);
    return {
        name: row?.name ?? null,
        trackIds: row?.items_accessible === 1 ? playlistModel.getPlaylistTracks(row.id).map((t) => t.id) : null
    };
}

/** The sources of a set, for its page. available: null = not read yet, false = cannot be read */
function describeSources(userId, playlistId) {
    return model.listSources(playlistId).map((source) => {
        const { name, trackIds } = readSource(userId, source);
        return {
            platform: source.platform,
            id: source.id,
            name,
            available: trackIds !== null,
            addedAt: source.addedAt
        };
    });
}

const key = (platform, id) => `${platform}:${id}`;

/**
 * Compare a set with its sources and apply the difference (whether it follows them or not:
 * the caller decides).
 * @returns {{added: number, marked: number, unreadable: Array<{platform, id, name}>}}
 */
function updateSet(userId, playlistId) {
    const sources = model.listSources(playlistId).map((source) => ({
        ...source,
        ...readSource(userId, source),
        snapshot: model.snapshotOf(source.rowId)
    }));
    const readable = sources.filter((s) => s.trackIds !== null);
    const unreadable = sources.filter((s) => s.trackIds === null);

    const known = new Set(sources.flatMap((s) => [...s.snapshot].map((id) => key(s.platform, id))));
    // where a track can still be: what the readable sources hold, and the last known content of the others
    const present = new Set([
        ...readable.flatMap((s) => s.trackIds.map((id) => key(s.platform, id))),
        ...unreadable.flatMap((s) => [...s.snapshot].map((id) => key(s.platform, id)))
    ]);

    const add = [];
    for (const { platform, trackIds } of readable) {
        for (const id of trackIds) {
            if (!known.has(key(platform, id))) {
                known.add(key(platform, id));
                add.push({ platform, id });
            }
        }
    }

    const mark = readable.flatMap(({ platform, snapshot, trackIds }) => {
        const now = new Set(trackIds);
        return [...snapshot].filter((id) => !now.has(id) && !present.has(key(platform, id))).map((id) => ({ platform, id }));
    });
    // back in a source: no longer marked
    const unmark = model.listRefs(playlistId)
        .filter((ref) => ref.sourceRemoved && present.has(key(ref.platform, ref.id)))
        .map(({ platform, id }) => ({ platform, id }));

    const result = model.applySourceUpdate(playlistId, {
        add,
        mark,
        unmark,
        snapshots: readable.map(({ rowId, trackIds }) => ({ rowId, trackIds }))
    });
    return { ...result, unreadable: unreadable.map(({ platform, id, name }) => ({ platform, id, name })) };
}

/**
 * Update every set of the user that follows its sources.
 * @returns {{sets: number, updated: number, added: number, marked: number,
 *            unreadable: Array<{setId: string, setName: string, platform: string, id: string, name: string|null}>}}
 */
function updateUser(userId) {
    const summary = { sets: 0, updated: 0, added: 0, marked: 0, unreadable: [] };
    for (const playlistId of model.listFollowed(userId)) {
        const set = model.find(userId, playlistId);
        if (!set) continue;
        try {
            const { added, marked, unreadable } = updateSet(userId, playlistId);
            summary.sets += 1;
            if (added || marked) summary.updated += 1;
            summary.added += added;
            summary.marked += marked;
            summary.unreadable.push(...unreadable.map((s) => ({ setId: set.id, setName: set.name, ...s })));
        } catch (error) {
            logger.error(`[Follow] Set ${playlistId} not updated: ${error.message}`);
        }
    }
    if (summary.added || summary.marked || summary.unreadable.length) {
        const { unreadable, ...counts } = summary;
        logger.info(`[Follow] User ${userId}: ${JSON.stringify({ ...counts, unreadable: unreadable.length })}`);
    }
    return summary;
}

/** Once the SoundCloud tracks of the user are all read (in the background), update the followed sets */
function afterSoundcloudLoad(userId) {
    return library.whenLoaded(userId)
        .then(() => updateUser(userId))
        .catch((error) => logger.error(`[Follow] Update after SoundCloud failed: ${error.message}`));
}

module.exports = { updateSet, updateUser, describeSources, afterSoundcloudLoad };
