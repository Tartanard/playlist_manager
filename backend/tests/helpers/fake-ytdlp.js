#!/usr/bin/env node
/**
 * Stand-in for yt-dlp (YTDLP_PATH), used by the backend tests and the browser tests: it reads
 * --paths, --audio-format and the URL, prints the "PF|" lines and writes a small file.
 * Never goes on the network. Behaviour by video id:
 *   failfailfai  "ERROR: ..." and exit code 1
 *   slowslowslo  title and some progress, then hangs until killed
 *   sametitle**  succeeds, with the title "Same title" (two videos, one file name)
 *   other ids    succeeds, with the title "Fake song <id>"
 * A playlist (--yes-playlist and list=) has the videos "playlist001" and "playlist002";
 * a list id containing "fail" adds "failfailfai" between them, "slow" adds "slowslowslo" last.
 * Its title is "Fake playlist <list id>".
 *
 * A search ("ytsearch<n>:<query>", with --flat-playlist) prints, for a track of 200 s, a live version
 * (200 s), an official video (215 s) and the official audio (201 s, the right one). By query:
 *   "failsearch"    "ERROR: ..." and exit code 1        "slowsearch"  hangs until killed
 *   "nomatch"       only results of 400 s               "nothing"     no result
 *   "slowdownload"  the official audio is "slowslowslo" (its download hangs)
 *   "faildownload"  the official audio is "failfailfai" (its download fails)
 *
 * Optional, for the tests of the process handling:
 *   FAKE_YTDLP_ARGS_FILE   the received arguments are written there (JSON)
 *   FAKE_YTDLP_PIDS_FILE   "slow" starts a child (like ffmpeg) and writes both pids there
 *   FAKE_YTDLP_STUBBORN    "slow" and its child ignore SIGTERM
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];

if (args.includes('--flat-playlist')) {
    search(option('--').replace(/^ytsearch\d*:/, ''));
    return;
}

function search(query) {
    if (query.includes('failsearch')) {
        process.stderr.write('ERROR: [youtube:search] Unable to download API page\n');
        process.exitCode = 1;
        return;
    }
    if (query.includes('slowsearch')) {
        setInterval(() => {}, 1000);
        return;
    }
    if (query.includes('nothing')) return;
    const id = (kind) => crypto.createHash('sha1').update(`${kind}:${query}`).digest('base64url').slice(0, 11);
    const far = query.includes('nomatch');
    let audio = id('audio');
    if (query.includes('slowdownload')) audio = 'slowslowslo';
    if (query.includes('faildownload')) audio = 'failfailfai';
    const results = [
        { id: id('live'), title: `${query} (Live)`, channel: 'A fan', duration: far ? 400 : 200 },
        { id: id('video'), title: `${query} (Official Video)`, channel: 'Artist', duration: far ? 400 : 215 },
        { id: audio, title: `${query} (Official Audio)`, channel: 'Artist', duration: far ? 400 : 201 }
    ];
    for (const result of results) process.stdout.write(`PF|result|${JSON.stringify(result)}\n`);
}

const directory = option('--paths');
const format = option('--audio-format');
const url = new URL(option('--'));
const list = args.includes('--yes-playlist') ? url.searchParams.get('list') : null;

let videos = [url.searchParams.get('v')];
if (list) {
    videos = ['playlist001', ...(list.includes('fail') ? ['failfailfai'] : []), 'playlist002',
        ...(list.includes('slow') ? ['slowslowslo'] : [])];
}

if (process.env.FAKE_YTDLP_ARGS_FILE) {
    fs.writeFileSync(process.env.FAKE_YTDLP_ARGS_FILE, JSON.stringify(args));
}

const print = (...fields) => process.stdout.write(`PF|${fields.join('|')}\n`);

function hang() {
    const stubborn = Boolean(process.env.FAKE_YTDLP_STUBBORN);
    if (stubborn) process.on('SIGTERM', () => {});
    if (process.env.FAKE_YTDLP_PIDS_FILE) {
        const script = `${stubborn ? "process.on('SIGTERM', () => {});" : ''} setInterval(() => {}, 1000);`;
        const child = spawn(process.execPath, ['-e', script], { stdio: 'ignore' });
        fs.writeFileSync(process.env.FAKE_YTDLP_PIDS_FILE, JSON.stringify([process.pid, child.pid]));
    }
    setInterval(() => {}, 1000);
}

let failures = 0;
for (let i = 0; i < videos.length; i++) {
    const id = videos[i];
    const position = list ? [i + 1, videos.length] : ['NA', 'NA'];

    if (id === 'failfailfai') {
        process.stderr.write(`ERROR: [youtube] ${id}: Video unavailable\n`);
        failures++;
        continue;
    }

    const title = id.startsWith('sametitle') ? 'Same title' : `Fake song ${id}`;
    print('title', id, title);
    print('source', id, ...(args.includes('--cookies') ? ['mp4a.40.2', '256.1'] : ['mp4a.40.2', '129.5']));
    if (list) print('playlist', `Fake playlist ${list}`);
    const name = `${title}.${format}`;

    if (id === 'slowslowslo') {
        fs.writeFileSync(path.join(directory, `${name}.part`), 'partial');
        print('progress', id, ' 10.0%', ...position);
        print('progress', id, ' 40.0%', ...position);
        hang();
        break;
    }

    print('progress', id, ' 50.0%', ...position);
    print('progress', id, '100.0%', ...position);
    const file = path.join(directory, name);
    fs.writeFileSync(file, `fake ${format} audio of ${id}`);
    print('file', id, file);
}

if (failures) process.exitCode = 1;
