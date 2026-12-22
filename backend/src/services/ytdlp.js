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
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_LINE = 8 * 1024;
const MAX_KEPT_LINES = 10;
const MAX_TITLE = 500;
const MAX_MESSAGE = 200;
// after yt-dlp has exited, how long a leftover child may keep its output open
const EXIT_DRAIN_MS = 3000;
// not needed by yt-dlp or by what it starts
const SECRETS = ['ENCRYPTION_KEY', 'INTERNAL_API_SECRET', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET',
    'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];

const WINDOWS = process.platform === 'win32';

/** YTDLP_PATH, or "yt-dlp" found in the PATH (read at each call) */
function executable() {
    const configured = process.env.YTDLP_PATH || 'yt-dlp';
    // the process runs in the staging folder: a relative path must be resolved before
    return configured.includes('/') ? path.resolve(configured) : configured;
}

const MAX_COOKIES_SIZE = 1024 * 1024;

/**
 * YTDLP_COOKIES_FILE (optional, read at each call): the cookies of a YouTube account, exported from a
 * browser. With YouTube Premium, YouTube then gives 256 kb/s audio.
 * status: null (not set), 'ready', 'missing', or 'invalid' (not a cookies.txt, or signed out: yt-dlp
 * writes the file again after each run, without the session once YouTube has ended it).
 * Only a 'ready' file is given to yt-dlp, which would fail on a wrong one and create a missing one.
 */
function cookies() {
    const configured = process.env.YTDLP_COOKIES_FILE?.trim();
    if (!configured) return { file: null, status: null };
    const file = path.resolve(configured);
    try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size > MAX_COOKIES_SIZE) return { file: null, status: 'invalid' };
        fs.accessSync(file, fs.constants.R_OK | fs.constants.W_OK);
        const names = new Set(fs.readFileSync(file, 'utf8').split(/\r?\n/)
            .map((line) => line.replace(/^#HttpOnly_/, '').split('\t'))
            .filter((fields) => fields.length === 7 && /(^|\.)youtube\.com$/.test(fields[0]) && fields[6])
            .map((fields) => fields[5]));
        // what yt-dlp looks for to consider itself signed in
        const signedIn = names.has('LOGIN_INFO')
            && ['SAPISID', '__Secure-1PAPISID', '__Secure-3PAPISID'].some((name) => names.has(name));
        return signedIn ? { file, status: 'ready' } : { file: null, status: 'invalid' };
    } catch (error) {
        return { file: null, status: error.code === 'ENOENT' ? 'missing' : 'invalid' };
    }
}

const SELECTORS = {
    m4a: 'bestaudio[ext=m4a]/bestaudio/best',
    mp3: 'bestaudio/best'
};

function buildArgs({ url, format, playlist, directory }) {
    const { file: cookiesFile } = cookies();
    return [
        '--ignore-config',
        '--js-runtimes', `node:${process.execPath}`,
        playlist ? '--yes-playlist' : '--no-playlist',
        ...(playlist ? ['--playlist-items', `1:${MAX_PLAYLIST_ITEMS}`] : []),
        // a live stream would be recorded until it ends
        '--match-filters', '!is_live',
        // web_music is where YouTube gives the 256 kb/s audio of Premium
        ...(cookiesFile ? ['--cookies', cookiesFile, '--extractor-args', 'youtube:player_client=default,web_music'] : []),
        '--no-exec',
        // the date of a file is when it was downloaded (the folder list is sorted on it)
        '--no-mtime',
        '--socket-timeout', '30',
        '--encoding', 'utf-8',
        '--windows-filenames',
        '--newline',
        '--no-colors',
        // YouTube has AAC (128 kb/s, little above 16 kHz; 256 kb/s with Premium), copied as it is in m4a,
        // and Opus (about 130-145 kb/s, up to 20 kHz); an mp3 is encoded (best VBR) from the best one
        '-f', SELECTORS[format],
        '-x',
        '--audio-format', format,
        '--audio-quality', '0',
        '--embed-metadata',
        '--embed-thumbnail',
        '--paths', directory,
        // the title only: the video id is kept in the database (local_files.video_id)
        '-o', '%(title).150B.%(ext)s',
        '--progress',
        '--progress-template',
        'download:PF|progress|%(info.id)s|%(progress._percent_str)s|%(info.playlist_index)s|%(info.n_entries)s',
        '--print', 'before_dl:PF|title|%(id)s|%(title)s',
        '--print', 'before_dl:PF|source|%(id)s|%(acodec)s|%(abr)s',
        ...(playlist ? ['--print', 'before_dl:PF|playlist|%(playlist_title,playlist_id)s'] : []),
        '--print', 'after_move:PF|file|%(id)s|%(filepath)s',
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
    if (type === 'playlist' && fields.length >= 1) {
        const title = fields.join('|').trim();
        return title && title !== 'NA' ? { type, title: title.slice(0, MAX_TITLE) } : null;
    }
    if (type === 'source' && fields.length >= 3) {
        const kbps = Math.round(parseFloat(fields[2]));
        const codec = { mp4a: 'AAC', opus: 'Opus' }[fields[1].split('.')[0]];
        return codec && kbps > 0 ? { type, codec, kbps } : null;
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
    if (type === 'file' && fields.length >= 2) {
        return { type, videoId: VIDEO_ID.test(fields[0]) ? fields[0] : null, filepath: fields.slice(1).join('|') };
    }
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
 * onTitle(title), onPlaylist(title) (a playlist only), onSource({ codec, kbps }) (what YouTube gives), onProgress({ percent, itemIndex, itemCount })
 * and onFile({ filepath, videoId }) follow its output.
 * It is stopped when, for idleTimeoutMs, it prints nothing and its folder does not change
 * (a conversion prints nothing, however long it is).
 *
 * @returns {{ done: Promise<object>, stop: () => void, kill: () => void }}
 *   done never rejects: { code, signal, spawnError, timedOut, errors, errorCount, log }
 *   stop(): SIGTERM, then SIGKILL after killGraceMs. kill(): SIGKILL at once.
 */
function run({ url, format, playlist, directory, idleTimeoutMs, killGraceMs, onTitle, onPlaylist, onSource, onProgress, onFile }) {
    const result = { code: null, signal: null, spawnError: null, timedOut: false, errors: [], errorCount: 0, log: [] };
    const env = { ...process.env };
    for (const name of SECRETS) delete env[name];

    let child;
    try {
        child = spawn(executable(), buildArgs({ url, format, playlist, directory }), {
            cwd: directory,
            env,
            // a process group does not exist on Windows (and "detached" would open a console there)
            detached: !WINDOWS,
            windowsHide: true,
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
        if (WINDOWS) {
            // no signals there: taskkill ends the whole tree (yt-dlp and its ffmpeg)
            try {
                spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
                    .on('error', () => child.kill());
            } catch {
                child.kill();
            }
            return;
        }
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
            else if (event.type === 'playlist') onPlaylist?.(event.title);
            else if (event.type === 'source') onSource?.({ codec: event.codec, kbps: event.kbps });
            else if (event.type === 'progress') onProgress?.(event);
            else onFile?.(event);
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

const MAX_SEARCH_OUTPUT = 256 * 1024;

/** One search result line: "PF|result|{json}" (printed by --print with the j conversion) */
function parseResult(line) {
    if (!line.startsWith('PF|result|')) return null;
    let entry;
    try {
        entry = JSON.parse(line.slice('PF|result|'.length));
    } catch {
        return null;
    }
    if (!entry || !VIDEO_ID.test(entry.id ?? '')) return null;
    const duration = Number(entry.duration);
    return {
        id: entry.id,
        title: String(entry.title ?? '').slice(0, MAX_TITLE),
        channel: entry.channel ? String(entry.channel).slice(0, MAX_TITLE) : null,
        durationSec: Number.isFinite(duration) && duration > 0 ? duration : null
    };
}

/**
 * Search YouTube, without downloading: "ytsearch<count>:<query>" (no API key needed).
 * @returns {{ done: Promise<Array<{id, title, channel, durationSec}>>, stop: () => void }}
 *   done rejects with a short message when yt-dlp fails, cannot start, or takes more than timeoutMs
 */
function search(query, { count = 5, timeoutMs = 60000 } = {}) {
    const env = { ...process.env };
    for (const name of SECRETS) delete env[name];
    const args = [
        '--ignore-config',
        '--js-runtimes', `node:${process.execPath}`,
        '--flat-playlist',
        '--no-exec',
        '--socket-timeout', '30',
        '--encoding', 'utf-8',
        '--no-colors',
        '--print', 'PF|result|%(.{id,title,channel,duration})j',
        // after "--", the query cannot be read as an option
        '--', `ytsearch${count}:${query.replace(/[\r\n]+/g, ' ')}`
    ];

    let child;
    let stopped = false;
    const done = new Promise((resolve, reject) => {
        try {
            child = spawn(executable(), args, { env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (error) {
            reject(new Error(`yt-dlp could not be started (${error.code ?? error.message})`));
            return;
        }
        let out = '';
        let errors = '';
        const timer = setTimeout(() => {
            stopped = 'timeout';
            child.kill('SIGKILL');
        }, timeoutMs);
        child.stdout.setEncoding('utf8').on('data', (chunk) => {
            if (out.length < MAX_SEARCH_OUTPUT) out += chunk;
        });
        child.stderr.setEncoding('utf8').on('data', (chunk) => {
            if (errors.length < MAX_SEARCH_OUTPUT) errors += chunk;
        });
        child.on('error', (error) => {
            clearTimeout(timer);
            reject(new Error(error.code === 'ENOENT'
                ? 'yt-dlp was not found. Install it or set YTDLP_PATH.'
                : 'yt-dlp could not be started. Check YTDLP_PATH.'));
        });
        child.on('close', (code) => {
            clearTimeout(timer);
            if (stopped === 'timeout') return reject(new Error('The YouTube search took too long'));
            if (stopped) return reject(new Error('The YouTube search was stopped'));
            const results = out.split(/\r?\n/).map(parseResult).filter(Boolean);
            const error = errors.split(/\r?\n/).filter((l) => l.startsWith('ERROR:')).pop();
            if (code !== 0 && !results.length) {
                return reject(new Error(error ? readableError(error) : `yt-dlp failed (exit code ${code})`));
            }
            resolve(results);
        });
    });
    return {
        done,
        stop() {
            if (!child || stopped) return;
            stopped = true;
            child.kill('SIGKILL');
        }
    };
}

module.exports = { run, search, buildArgs, cookies, parseLine, parseResult, readableError, MAX_PLAYLIST_ITEMS };
