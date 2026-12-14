/**
 * Starts and stops the two servers (backend, then frontend) as child processes of the given runtime:
 * Electron itself with ELECTRON_RUN_AS_NODE=1 once packaged, so that no Node has to be installed.
 * Free of any Electron API, so that it can be tested with a plain Node.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const STARTUP_TIMEOUT_MS = 60_000;

/** A port nobody uses, for the backend (the frontend one is fixed, see config.js) */
function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

/** Resolves true when something listens on the port */
function isPortUsed(port) {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host: '127.0.0.1' });
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
    });
}

function ping(url) {
    return new Promise((resolve) => {
        const request = http.get(url, (response) => { response.resume(); resolve(true); });
        request.setTimeout(2000, () => { request.destroy(); resolve(false); });
        request.once('error', () => resolve(false));
    });
}

/**
 * Starts one server and resolves when it answers on `url`.
 * Rejects, with the end of its output, if it stops first or does not answer in time.
 */
function startOne({ name, runtime, script, cwd, env, url, logFile, timeoutMs = STARTUP_TIMEOUT_MS }) {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const log = fs.createWriteStream(logFile, { flags: 'w' });
    const child = spawn(runtime, [script], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const tail = [];
    for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', (chunk) => {
            log.write(chunk);
            tail.push(...chunk.toString().split('\n').filter(Boolean));
            tail.splice(0, Math.max(0, tail.length - 15));
        });
    }

    const handle = { name, child, exited: false };
    const ready = new Promise((resolve, reject) => {
        const fail = (reason) => reject(new Error(`${name}: ${reason}\n${tail.join('\n')}`));
        child.once('error', (error) => fail(error.message));
        child.once('exit', (code, signal) => {
            handle.exited = true;
            log.end();
            fail(`stopped at start (${signal ?? `code ${code}`})`);
        });
        const deadline = Date.now() + timeoutMs;
        (async () => {
            while (!handle.exited) {
                if (await ping(url)) return resolve();
                if (Date.now() > deadline) return fail('does not answer');
                await new Promise((r) => setTimeout(r, 300));
            }
        })();
    });
    return { handle, ready };
}

/** Ends a server and what it started (a download is a child of the backend) */
function stopOne(handle, graceMs = 8000) {
    const { child } = handle;
    if (handle.exited || child.exitCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
        child.once('exit', resolve);
        if (process.platform === 'win32') {
            // no signals on Windows: taskkill ends the whole tree
            spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
                .on('error', () => child.kill());
        } else {
            child.kill('SIGTERM'); // the backend stops its downloads, then exits
            setTimeout(() => child.kill('SIGKILL'), graceMs).unref();
        }
    });
}

/**
 * @param {object} o
 * @param {string} o.runtime executable that runs the scripts
 * @param {string} o.backendDir folder holding src/server.js
 * @param {string} o.frontendDir folder holding server.js (Next.js standalone output)
 * @param {{ backend: object, frontend: object }} o.env
 * @param {number} o.backendPort
 * @param {number} o.frontendPort
 * @param {string} o.logsDir
 * @returns {Promise<{ stop: () => Promise<void> }>}
 */
async function startServers({ runtime, backendDir, frontendDir, env, backendPort, frontendPort, logsDir }) {
    if (await isPortUsed(frontendPort)) {
        throw new Error(`Port ${frontendPort} is already used by another program. Close it, then start again.`);
    }
    const started = [];
    const stop = async () => { await Promise.all(started.map((handle) => stopOne(handle))); };
    try {
        const backend = startOne({
            name: 'backend', runtime, script: path.join(backendDir, 'src', 'server.js'), cwd: backendDir,
            env: env.backend, url: `http://127.0.0.1:${backendPort}/health`, logFile: path.join(logsDir, 'backend.log'),
        });
        started.push(backend.handle);
        await backend.ready;

        const frontend = startOne({
            name: 'frontend', runtime, script: path.join(frontendDir, 'server.js'), cwd: frontendDir,
            env: env.frontend, url: `http://127.0.0.1:${frontendPort}/`, logFile: path.join(logsDir, 'frontend.log'),
        });
        started.push(frontend.handle);
        await frontend.ready;
    } catch (error) {
        await stop();
        throw error;
    }
    return { stop };
}

module.exports = { startServers, freePort, isPortUsed };
