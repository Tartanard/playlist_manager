const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../config/database');
const downloads = require('./downloadService');

/**
 * Audio files of the download folder, as tracks of a set. A file is identified by the SHA-256 of
 * its content, so that it is still found after being renamed. Its last known name is kept in
 * `local_files`: when the content changed (tags edited in another program), the file of that
 * name is taken instead. A file both renamed and changed is lost (shown as not found).
 */

const PLATFORM = 'local';
const MAX_NAME_LENGTH = 255;
// the names given by the downloads: "<title> [<YouTube video id>].<ext>"
const DOWNLOADED_NAME = /^(.*) \[([A-Za-z0-9_-]{11})\]\.[^.]+$/;

/** full path -> { size, mtimeMs, hash: Promise<string> }: a file is read again only when it changed */
const hashes = new Map();

/** SHA-256 of a regular file (the callers checked that it is one) */
async function hashFile(file) {
    const { size, mtimeMs } = await fs.promises.stat(file);
    const cached = hashes.get(file);
    if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached.hash;

    const hash = new Promise((resolve, reject) => {
        const digest = crypto.createHash('sha256');
        fs.createReadStream(file)
            .on('error', reject)
            .on('data', (chunk) => digest.update(chunk))
            .on('end', () => resolve(digest.digest('hex')));
    });
    hashes.set(file, { size, mtimeMs, hash });
    hash.catch(() => {
        if (hashes.get(file)?.hash === hash) hashes.delete(file);
    });
    return hash;
}

function remember(hash, name) {
    db.prepare(`
        INSERT INTO local_files (hash, name) VALUES (?, ?)
        ON CONFLICT(hash) DO UPDATE SET name = excluded.name, updated_at = CURRENT_TIMESTAMP
        WHERE name != excluded.name
    `).run(hash, name);
}

/**
 * The reference of an audio file at the root of the download folder (nothing else can be added).
 * @returns {Promise<{platform: 'local', id: string}>}
 * @throws DownloadError 404 file_not_found
 */
async function identify(name) {
    const { directory } = await downloads.findFile(name);
    let hash;
    try {
        hash = await hashFile(path.join(directory, name));
    } catch {
        throw downloads.fileNotFound(); // removed in the meantime
    }
    remember(hash, name);
    return { platform: PLATFORM, id: hash };
}

/**
 * Where the files of these references are now.
 * @param {string[]} ids - hashes
 * @returns {Promise<Map<string, {name: string|null, found: boolean}>>} name: the last known one when not found
 */
async function locate(ids) {
    const located = new Map();
    const wanted = [...new Set(ids)];
    if (!wanted.length) return located;

    const known = new Map(db
        .prepare('SELECT hash, name FROM local_files WHERE hash IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(wanted))
        .map((row) => [row.hash, row.name]));

    const directory = downloads.downloadDirectory();
    const files = (directory && (await downloads.listFiles(directory))) || [];
    const present = new Set(files.map((f) => f.name));
    for (const file of hashes.keys()) {
        if (path.dirname(file) === directory && !present.has(path.basename(file))) hashes.delete(file);
    }
    const hashOf = (name) => hashFile(path.join(directory, name)).catch(() => null);

    // every file of the folder, read only when a file is not under its last known name
    let byHash = null;
    async function scan() {
        if (!byHash) {
            byHash = new Map();
            // one at a time, most recent first: the first file with a content wins
            for (const { name } of files) {
                const hash = await hashOf(name);
                if (hash && !byHash.has(hash)) byHash.set(hash, name);
            }
        }
        return byHash;
    }

    for (const id of wanted) {
        const last = known.get(id) ?? null;
        const stillThere = last !== null && present.has(last);
        let name = null;
        if (stillThere && (await hashOf(last)) === id) name = last;
        else if (files.length) name = (await scan()).get(id) ?? (stillThere ? last : null);

        if (name && name !== last) remember(id, name);
        located.set(id, { name: name ?? last, found: name !== null });
    }
    return located;
}

/** What a set shows of a file, found or not */
function describe(name) {
    if (!name) return { title: null, fileName: null, externalUrl: null };
    const downloaded = DOWNLOADED_NAME.exec(name);
    return {
        title: downloaded ? downloaded[1] : name.replace(/\.[^.]+$/, ''),
        fileName: name,
        externalUrl: downloaded ? youtubeUrl(downloaded[2]) : null
    };
}

/** Link a platform track to its downloaded file (replaces the link it had) */
function link({ platform, id }, hash, videoId) {
    db.prepare(`
        INSERT INTO track_files (platform, external_id, hash, video_id) VALUES (?, ?, ?, ?)
        ON CONFLICT(platform, external_id) DO UPDATE
        SET hash = excluded.hash, video_id = excluded.video_id, created_at = CURRENT_TIMESTAMP
    `).run(platform, id, hash, videoId ?? null);
}

/**
 * The files linked to these platform tracks.
 * @returns {Map<string, {hash: string, videoId: string|null}>} key "platform:id"
 */
function linksOf(refs) {
    const wanted = refs.filter((r) => r.platform !== PLATFORM);
    if (!wanted.length) return new Map();
    const rows = db.prepare(`
        SELECT f.platform, f.external_id AS id, f.hash, f.video_id AS videoId
        FROM track_files f
        JOIN json_each(?) j ON j.value ->> '$.platform' = f.platform AND j.value ->> '$.id' = f.external_id
    `).all(JSON.stringify(wanted.map(({ platform, id }) => ({ platform, id }))));
    return new Map(rows.map((r) => [`${r.platform}:${r.id}`, { hash: r.hash, videoId: r.videoId }]));
}

const youtubeUrl = (videoId) => (videoId ? `https://www.youtube.com/watch?v=${videoId}` : null);

/** For the tests: forget the hashes read */
function reset() {
    hashes.clear();
}

module.exports = { PLATFORM, MAX_NAME_LENGTH, identify, locate, describe, link, linksOf, youtubeUrl, reset };
