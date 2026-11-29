const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * One run of yt-dlp: command line, reading of its output, and stopping it.
 * It is started in its own process group, so that stopping it also stops its ffmpeg children.
 * Never through a shell.
 */

const MAX_PLAYLIST_ITEMS = 200;
const MAX_LINE = 8 * 1024;
const MAX_KEPT_LINES = 10;
const MAX_TITLE = 500;
const MAX_MESSAGE = 200;
// after yt-dlp has exited, how long a leftover child may keep its output open
const EXIT_DRAIN_MS = 3000;
// not needed by yt-dlp or by what it starts
const SECRETS = ['ENCRYPTION_KEY', 'INTERNAL_API_SECRET', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET',
    'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];

/** YTDLP_PATH, or "yt-dlp" found in the PATH (read at each call) */
function executable() {
    const configured = process.env.YTDLP_PATH || 'yt-dlp';
    // the process runs in the staging folder: a relative path must be resolved before
    return configured.includes('/') ? path.resolve(configured) : configured;
}

function buildArgs({ url, format, playlist, directory }) {
    return [
        '--ignore-config',
        '--js-runtimes', `node:${process.execPath}`,
        playlist ? '--yes-playlist' : '--no-playlist',
        ...(playlist ? ['--playlist-items', `1:${MAX_PLAYLIST_ITEMS}`] : []),
        // a live stream would be recorded until it ends
        '--match-filters', '!is_live',
        '--no-exec',
        // the date of a file is when it was downloaded (the folder list is sorted on it)
        '--no-mtime',
        '--socket-timeout', '30',
        '--encoding', 'utf-8',
        '--windows-filenames',
        '--newline',
        '--no-colors',
        '-f', `bestaudio[ext=${format}]/bestaudio/best`,
        '-x',
        '--audio-format', format,
        '--audio-quality', '0',
        '--embed-metadata',
        '--embed-thumbnail',
        '--paths', directory,
        '-o', '%(title).150B [%(id)s].%(ext)s',
        '--progress',
        '--progress-template',
        'download:PF|progress|%(info.id)s|%(progress._percent_str)s|%(info.playlist_index)s|%(info.n_entries)s',
        '--print', 'before_dl:PF|title|%(id)s|%(title)s',
        '--print', 'after_move:PF|file|%(filepath)s',
        '--', url
    ];
}

const positiveInteger = (value) => (/^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null);

/** Read one "PF|..." line. Missing values are printed as NA. */
function parseLine(line) {
    if (!line.startsWith('PF|')) return null;
    const [, type, ...fields] = line.split('|');

    if (type === 'title' && fields.length >= 2) {
        const title = fields.slice(1).join('|').trim(); // a title may contain "|"
        return title && title !== 'NA' ? { type, title: title.slice(0, MAX_TITLE) } : null;
    }
    if (type === 'progress' && fields.length >= 4) {
        const percent = parseFloat(fields[1]);
        return {
            type,
            percent: Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : null,
            itemIndex: positiveInteger(fields[2]),
            itemCount: positiveInteger(fields[3])
        };
    }
    if (type === 'file' && fields.length >= 1) return { type, filepath: fields.join('|') };
    return null;
}

/** An "ERROR: ..." line of yt-dlp as a short message, without server paths */
function readableError(line, directories = []) {
    let message = line.replace(/^ERROR:\s*/, '').replace(/^\[[^\]]*\]\s*(?:[A-Za-z0-9_-]+:\s+)?/, '');
    message = message.split(/;\s*please report/i)[0].replace(/https?:\/\/\S+/g, '');
    for (const directory of [...directories, os.homedir()]) {
        if (directory && directory.length > 1) message = message.split(directory).join('');
    }
    message = message
        .replace(/(['"])\/.*?\1/g, '$1...$1')
        .replace(/(^|[\s(=:])\/[^\s'"():]*/g, '$1...')
        .replace(/\s+/g, ' ')
        .trim();
    return message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE - 3)}...` : message;
}

/** Names and sizes of the files being written: it changes as long as ffmpeg works */
function snapshot(directory) {
    try {
        return fs.readdirSync(directory)
            .map((name) => `${name}:${fs.statSync(path.join(directory, name)).size}`)
            .join('|');
    } catch {
        return ''; // a file renamed in the meantime
    }
}

/**
 * Start yt-dlp.
 * onTitle(title), onProgress({ percent, itemIndex, itemCount }) and onFile(path) follow its output.
 * It is stopped when, for idleTimeoutMs, it prints nothing and its folder does not change
 * (a conversion prints nothing, however long it is).
 *
 * @returns {{ done: Promise<object>, stop: () => void, kill: () => void }}
 *   done never rejects: { code, signal, spawnError, timedOut, errors, errorCount, log }
 *   stop(): SIGTERM, then SIGKILL after killGraceMs. kill(): SIGKILL at once.
 */
function run({ url, format, playlist, directory, idleTimeoutMs, killGraceMs, onTitle, onProgress, onFile }) {
    const result = { code: null, signal: null, spawnError: null, timedOut: false, errors: [], errorCount: 0, log: [] };
    const env = { ...process.env };
    for (const name of SECRETS) delete env[name];

    let child;
    try {
        child = spawn(executable(), buildArgs({ url, format, playlist, directory }), {
            cwd: directory,
            env,
            detached: true,
            shell: false,
            stdio: ['ignore', 'pipe', 'pipe']
        });
    } catch (error) {
        result.spawnError = error;
        return { done: Promise.resolve(result), stop() {}, kill() {} };
    }

    let closed = false;
    let idleTimer = null;
    let killTimer = null;
    let drainTimer = null;

    const signalGroup = (signal) => {
        if (closed || !child.pid) return;
        try {
            process.kill(-child.pid, signal);
        } catch (error) {
            if (error.code !== 'ESRCH') child.kill(signal);
        }
    };
    const kill = () => signalGroup('SIGKILL');
    const stop = () => {
        signalGroup('SIGTERM');
        if (!closed && !killTimer) killTimer = setTimeout(kill, killGraceMs);
    };
    let seen = '';
    const watch = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            const files = snapshot(directory);
            if (files !== seen) {
                seen = files;
                return watch();
            }
            result.timedOut = true;
            stop();
        }, idleTimeoutMs);
    };

    const keep = (list, line) => {
        list.push(line.slice(0, 1000));
        if (list.length > MAX_KEPT_LINES) list.shift();
    };

    const handleLine = (line, isError) => {
        const event = parseLine(line);
        if (event) {
            if (event.type === 'title') onTitle?.(event.title);
            else if (event.type === 'progress') onProgress?.(event);
            else onFile?.(event.filepath);
            return;
        }
        if (line.startsWith('ERROR:')) {
            result.errorCount++;
            keep(result.errors, line);
        }
        if (isError && line.trim()) keep(result.log, line);
    };

    // our lines come on stdout and the errors on stderr; both are read the same way
    const read = (stream, isError) => {
        let buffer = '';
        stream.setEncoding('utf8');
        stream.on('data', (chunk) => {
            watch();
            const lines = (buffer + chunk).split(/[\r\n]+/);
            buffer = lines.pop();
            if (buffer.length > MAX_LINE) buffer = buffer.slice(0, MAX_LINE);
            lines.forEach((line) => handleLine(line, isError));
        });
        stream.on('end', () => {
            if (buffer) handleLine(buffer, isError);
        });
        stream.on('error', () => {});
    };

    const done = new Promise((resolve) => {
        child.on('error', (error) => {
            if (!child.pid) result.spawnError = error;
        });
        child.on('exit', () => {
            drainTimer = setTimeout(() => {
                kill();
                child.stdout.destroy();
                child.stderr.destroy();
            }, EXIT_DRAIN_MS);
        });
        child.on('close', (code, signal) => {
            kill(); // nothing of the group must survive (an ffmpeg that ignored SIGTERM...)
            closed = true;
            clearTimeout(idleTimer);
            clearTimeout(killTimer);
            clearTimeout(drainTimer);
            result.code = code;
            result.signal = signal;
            resolve(result);
        });
    });

    read(child.stdout, false);
    read(child.stderr, true);
    watch();

    return { done, stop, kill };
}

module.exports = { run, buildArgs, parseLine, readableError, MAX_PLAYLIST_ITEMS };
