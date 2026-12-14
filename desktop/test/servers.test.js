const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { startServers, freePort, isPortUsed } = require('../lib/servers');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pf-servers-'));

/** A folder with a server script: src/server.js for the backend, server.js for the frontend */
function fakeServers(backendScript, frontendScript) {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 'backend', 'src'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'frontend'));
    fs.writeFileSync(path.join(dir, 'backend', 'src', 'server.js'), backendScript);
    fs.writeFileSync(path.join(dir, 'frontend', 'server.js'), frontendScript);
    return { backendDir: path.join(dir, 'backend'), frontendDir: path.join(dir, 'frontend'), logsDir: path.join(dir, 'logs') };
}

const listener = (port) => `require('http').createServer((q, r) => r.end('ok')).listen(${port}, '127.0.0.1');`;

test('both servers are started, then stopped', async () => {
    const [backendPort, frontendPort] = [await freePort(), await freePort()];
    const dirs = fakeServers(listener(backendPort), listener(frontendPort));
    const servers = await startServers({ runtime: process.execPath, ...dirs, env: { backend: process.env, frontend: process.env }, backendPort, frontendPort });
    assert.equal(await isPortUsed(backendPort), true);
    assert.equal(await isPortUsed(frontendPort), true);
    await servers.stop();
    assert.equal(await isPortUsed(backendPort), false);
    assert.equal(await isPortUsed(frontendPort), false);
});

test('a server that stops at start is reported with its last output, and nothing stays running', async () => {
    const [backendPort, frontendPort] = [await freePort(), await freePort()];
    const dirs = fakeServers('console.error("ENCRYPTION_KEY is missing"); process.exit(1);', listener(frontendPort));
    await assert.rejects(
        startServers({ runtime: process.execPath, ...dirs, env: { backend: process.env, frontend: process.env }, backendPort, frontendPort }),
        /backend: stopped at start[\s\S]*ENCRYPTION_KEY is missing/,
    );
    assert.equal(await isPortUsed(frontendPort), false);
});

test('a frontend that fails stops the backend that was already running', async () => {
    const [backendPort, frontendPort] = [await freePort(), await freePort()];
    const dirs = fakeServers(listener(backendPort), 'process.exit(2);');
    await assert.rejects(
        startServers({ runtime: process.execPath, ...dirs, env: { backend: process.env, frontend: process.env }, backendPort, frontendPort }),
        /frontend: stopped at start/,
    );
    assert.equal(await isPortUsed(backendPort), false);
});

test('a port of the application already used says so', async () => {
    const server = net.createServer().listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();
    try {
        await assert.rejects(
            startServers({ runtime: process.execPath, backendDir: '/x', frontendDir: '/y', env: {}, backendPort: 1, frontendPort: port, logsDir: tmp() }),
            /already used by another program/,
        );
    } finally {
        server.close();
    }
});
