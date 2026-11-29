#!/usr/bin/env node
/**
 * Stand-in for yt-dlp (YTDLP_PATH), used by the backend tests and the browser tests: it reads
 * --paths, --audio-format and the URL, prints the "PF|" lines and writes a small file.
 * Never goes on the network. Behaviour by video id:
 *   failfailfai  "ERROR: ..." and exit code 1
 *   slowslowslo  title and some progress, then hangs until killed
 *   other ids    succeeds, with the title "Fake song <id>"
 * A playlist (--yes-playlist and list=) has the videos "playlist001" and "playlist002";
 * a list id containing "fail" adds "failfailfai" between them, "slow" adds "slowslowslo" last.
 *
 * Optional, for the tests of the process handling:
 *   FAKE_YTDLP_ARGS_FILE   the received arguments are written there (JSON)
 *   FAKE_YTDLP_PIDS_FILE   "slow" starts a child (like ffmpeg) and writes both pids there
 *   FAKE_YTDLP_STUBBORN    "slow" and its child ignore SIGTERM
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];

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

    print('title', id, `Fake song ${id}`);
    const name = `Fake song ${id} [${id}].${format}`;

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
    print('file', file);
}

if (failures) process.exitCode = 1;
