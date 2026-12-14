/** Playlist Finder as a desktop application: a window on the frontend, with both servers started beside it. */
const path = require('node:path');
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const config = require('./lib/config');
const { startServers, freePort } = require('./lib/servers');

// where stage.mjs put the servers: next to the application once packaged, in build/ otherwise
const RESOURCES = app.isPackaged ? path.join(process.resourcesPath, 'servers') : path.join(__dirname, 'build');
const SMOKE = process.env.PF_SMOKE === '1'; // start, load the page, print the result and quit (checks of a build)

let dataDir;
let servers = null;
let mainWindow = null;
let setupWindow = null;
let quitting = false;

const external = (url) => /^https?:\/\//.test(url) && shell.openExternal(url);
const inApp = (url) => url.startsWith(config.APP_URL) || url.startsWith('https://accounts.spotify.com/');

function openWindow(file, options = {}) {
    const window = new BrowserWindow({
        show: false,
        backgroundColor: '#0c0c11',
        icon: path.join(__dirname, 'assets', 'icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
        ...options,
    });
    window.once('ready-to-show', () => window.show());
    // a link to YouTube or SoundCloud opens in the browser of the user, not in the application
    window.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
    window.webContents.on('will-navigate', (event, url) => {
        if (url.startsWith('file:') || inApp(url)) return;
        event.preventDefault();
        external(url);
    });
    if (file) window.loadFile(path.join(__dirname, 'renderer', file));
    return window;
}

/** The form of the Spotify keys. Resolves when it is saved, false if closed without saving. */
function askSettings() {
    return new Promise((resolve) => {
        if (setupWindow) return setupWindow.focus();
        let saved = false;
        setupWindow = openWindow('setup.html', { width: 640, height: 720, parent: mainWindow ?? undefined, modal: Boolean(mainWindow), title: 'Settings' });
        setupWindow.setMenuBarVisibility(false);
        ipcMain.once('settings:saved', () => { saved = true; setupWindow?.close(); });
        setupWindow.on('closed', () => { setupWindow = null; ipcMain.removeAllListeners('settings:saved'); resolve(saved); });
    });
}

function paths() {
    return {
        backendDir: path.join(RESOURCES, 'backend'),
        // stage.mjs says where server.js is (it depends on the root Next.js took for the project)
        frontendDir: path.join(RESOURCES, require(path.join(RESOURCES, 'manifest.json')).frontendDir),
        binDir: path.join(RESOURCES, 'bin'),
        logsDir: path.join(dataDir, 'logs'),
    };
}

async function startAll() {
    const settings = config.loadSettings(dataDir);
    const secrets = config.loadSecrets(dataDir);
    const { backendDir, frontendDir, binDir, logsDir } = paths();
    const backendPort = await freePort();
    servers = await startServers({
        runtime: process.execPath,
        backendDir,
        frontendDir,
        backendPort,
        frontendPort: config.FRONTEND_PORT,
        logsDir,
        env: config.serverEnvironments({
            dataDir, settings, secrets, backendPort, binDir,
            defaultDownloadDir: path.join(app.getPath('music'), 'Playlist Finder'),
        }),
    });
}

async function stopAll() {
    const running = servers;
    servers = null;
    await running?.stop();
}

/** Starts the servers and shows the application. A failure is shown with the choice to change the settings. */
async function launch() {
    try {
        await startAll();
        await mainWindow.loadURL(config.APP_URL);
        if (SMOKE) {
            console.log(`SMOKE ok: "${await mainWindow.webContents.executeJavaScript('document.title')}"`);
            app.quit();
        }
    } catch (error) {
        if (SMOKE) {
            console.error(`SMOKE failed: ${error.message}`);
            process.exitCode = 1;
            return app.quit();
        }
        const { response } = await dialog.showMessageBox({
            type: 'error',
            title: 'Playlist Finder',
            message: 'The application could not start.',
            detail: `${error.message}\n\nLogs: ${paths().logsDir}`,
            buttons: ['Quit', 'Settings…', 'Open the logs'],
            defaultId: 0,
            cancelId: 0,
        });
        if (response === 2) shell.openPath(paths().logsDir);
        if (response === 1) { await askSettings(); await stopAll(); return launch(); }
        app.quit();
    }
}

/** Menu: the usual editing and window shortcuts, and the settings */
function buildMenu() {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        {
            label: 'Playlist Finder',
            submenu: [
                {
                    label: 'Settings…',
                    accelerator: 'CmdOrCtrl+,',
                    click: async () => {
                        if (!(await askSettings())) return;
                        await stopAll();
                        mainWindow?.loadFile(path.join(__dirname, 'renderer', 'loading.html'));
                        await launch();
                    },
                },
                { label: 'Open the download folder', click: () => shell.openPath(config.loadSettings(dataDir).downloadDir || path.join(app.getPath('music'), 'Playlist Finder')) },
                { label: 'Open the logs', click: () => shell.openPath(paths().logsDir) },
                { type: 'separator' },
                { role: 'quit' },
            ],
        },
        { role: 'editMenu' },
        { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }] },
    ]));
}

ipcMain.handle('settings:get', () => ({
    ...config.loadSettings(dataDir),
    redirectUri: config.REDIRECT_URI,
    defaultDownloadDir: path.join(app.getPath('music'), 'Playlist Finder'),
}));
ipcMain.handle('settings:save', (_event, settings) => {
    const saved = config.saveSettings(dataDir, settings);
    if (!config.isComplete(saved)) return { ok: false, error: 'Both Spotify keys are needed.' };
    return { ok: true };
});
ipcMain.handle('settings:choose-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(setupWindow ?? undefined, { properties: ['openDirectory', 'createDirectory'] });
    return canceled ? null : filePaths[0];
});
ipcMain.handle('open-external', (_event, url) => external(url));

// one copy at a time: both use the same database and the same port
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });

    app.whenReady().then(async () => {
        dataDir = app.getPath('userData');
        buildMenu();
        // the window exists first: the settings form is a dialog of it, and closing it all ends the application
        mainWindow = openWindow('loading.html', { width: 1280, height: 820, title: 'Playlist Finder' });
        mainWindow.on('closed', () => { mainWindow = null; });
        if (!SMOKE && !config.isComplete(config.loadSettings(dataDir))) {
            // first start: the Spotify keys, or leave
            if (!(await askSettings())) return app.quit();
        }
        await launch();
    });

    app.on('window-all-closed', () => app.quit());
    app.on('before-quit', (event) => {
        if (quitting || !servers) return;
        event.preventDefault(); // wait for the servers: a download must not stay behind
        quitting = true;
        stopAll().finally(() => app.quit());
    });
}
