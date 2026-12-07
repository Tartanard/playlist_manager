#!/usr/bin/env node
/**
 * Rename the files downloaded before sprint 16, "<title> [<video id>].<ext>", to "<title>.<ext>".
 * The video id is kept in the database (local_files.video_id): the YouTube link stays shown in
 * the sets. The sets find a file by its content, so they are not affected by the new name.
 *
 *   node scripts/rename-downloads.js           shows what would be renamed
 *   node scripts/rename-downloads.js --apply   renames
 *
 * DOWNLOAD_DIR and DB_PATH are read from backend/.env, as for the application.
 * A name already taken gets "(2)", "(3)"...: no file is ever overwritten.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const fs = require('fs');
const { initDatabase } = require('../src/db/init');
const downloads = require('../src/services/downloadService');
const localFiles = require('../src/services/localFiles');

async function main() {
    const apply = process.argv.includes('--apply');
    const directory = downloads.downloadDirectory();
    if (!directory) throw new Error('DOWNLOAD_DIR is not set (backend/.env)');
    const files = await downloads.listFiles(directory);
    if (!files) throw new Error(`Cannot read ${directory}`);
    if (apply) initDatabase();

    const taken = new Set(files.map((f) => f.name));
    let count = 0;
    for (const { name } of files) {
        const legacy = localFiles.legacyName(name);
        if (!legacy) continue;

        const extension = path.extname(legacy.name);
        const stem = legacy.name.slice(0, -extension.length);
        let target = legacy.name;
        for (let n = 2; taken.has(target); n++) target = `${stem} (${n})${extension}`;
        taken.add(target);
        count++;
        console.log(`${name}\n  -> ${target}`);
        if (!apply) continue;

        const destination = path.join(directory, target);
        if (!(await downloads.moveWithoutOverwrite(path.join(directory, name), destination))) {
            console.log('  skipped: the name was taken in the meantime');
            continue;
        }
        await localFiles.rememberDownload(destination, legacy.videoId);
    }

    if (!count) console.log('Nothing to rename.');
    else if (!apply) console.log(`\n${count} file(s) to rename: run again with --apply.`);
    else console.log(`\n${count} file(s) renamed.`);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
