require('../helpers/env');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const soundcloudSources = require('../../src/models/soundcloudSourceModel');
const soundcloud = require('../../src/services/soundcloudService');
const library = require('../../src/services/soundcloudLibrary');
const spotifyService = require('../../src/services/spotifyService');
const scheduler = require('../../src/services/syncScheduler');
const { createFakeSpotify, playlist, trackItem, jsonResponse } = require('../helpers/fakeSpotify');

/** Sprint 16: automatic sync timer */

const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const MINUTE = 60 * 1000;

let fake;
let me;
let other;
let tokensSeen; // access token of each Spotify API call, in order

function connect(email) {
    const id = userModel.createUser(email, email);
    // valid for a day: the fake clock moves hours ahead
    userModel.saveTokens(id, 'spotify', { accessToken: `AT-${id}`, refreshToken: `RT-${id}`, expiresIn: 86400 });
    return id;
}

const playlistCalls = () => fake.state.calls.filter((u) => u.includes('/me/playlists')).length;
const status = (userId = me) => request(app).get('/api/sync').set(asUser(userId));

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec(`DELETE FROM soundcloud_sources; DELETE FROM playlist_tracks; DELETE FROM tracks; DELETE FROM playlists;
             DELETE FROM platform_syncs; DELETE FROM oauth_tokens; DELETE FROM users;`);
    scheduler.reset();
    library.reset();
    me = connect('me@example.com');
    other = connect('other@example.com');
    fake = createFakeSpotify();
    fake.state.playlists = [playlist('p1', { total: 1 })];
    fake.state.items.p1 = [trackItem('t1')];
    tokensSeen = [];
    global.fetch = jest.fn((url, options) => {
        if (String(url).startsWith('https://api.spotify.com')) tokensSeen.push(options.headers.Authorization);
        return fake.fetch(url, options);
    });
    spotifyService.sleep = jest.fn(async () => {});
});

afterEach(() => {
    scheduler.reset();
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
    delete global.fetch;
    jest.restoreAllMocks();
});

describe('SYNC_EVERY_MINUTES', () => {
    test.each([
        [undefined, null], ['', null], ['  ', null], ['abc', null], ['0', null], ['-5', null],
        ['60', 60], ['2', 5], [30, 30]
    ])('%p -> %p', (value, minutes) => {
        expect(scheduler.parseMinutes(value)).toBe(minutes);
    });

    test('empty: off, nothing runs', async () => {
        expect(scheduler.start('')).toBe(false);
        const res = await status().expect(200);
        expect(res.body).toMatchObject({ enabled: false, everyMinutes: null, nextRunAt: null, last: null });
    });
});

describe('timer', () => {
    test('runs every interval, the users one after the other', async () => {
        jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
        expect(scheduler.start('60')).toBe(true);
        expect(scheduler.status(me)).toMatchObject({ enabled: true, everyMinutes: 60, last: null });

        await jest.advanceTimersByTimeAsync(59 * MINUTE);
        expect(fake.fetch).not.toHaveBeenCalled();

        await jest.advanceTimersByTimeAsync(MINUTE);
        // every call for the first user is done before the second one starts
        expect(tokensSeen.length).toBeGreaterThan(0);
        const firstOther = tokensSeen.indexOf(`Bearer AT-${other}`);
        expect(firstOther).toBeGreaterThan(0);
        expect(tokensSeen.slice(0, firstOther).every((t) => t === `Bearer AT-${me}`)).toBe(true);
        expect(tokensSeen.slice(firstOther).every((t) => t === `Bearer AT-${other}`)).toBe(true);

        const { last, nextRunAt } = scheduler.status(me);
        expect(last).toMatchObject({ spotify: { status: 'ok', playlists: 1, changed: 1 }, soundcloud: null });
        expect(new Date(nextRunAt).getTime()).toBe(Date.now() + 60 * MINUTE);

        await jest.advanceTimersByTimeAsync(60 * MINUTE);
        expect(playlistCalls()).toBe(4); // twice per user
        expect(scheduler.status(me).last.spotify).toMatchObject({ status: 'ok', changed: 0 }); // snapshot unchanged
    });

    test('stop() cancels the next run', async () => {
        jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
        scheduler.start('10');
        scheduler.stop();
        await jest.advanceTimersByTimeAsync(30 * MINUTE);
        expect(fake.fetch).not.toHaveBeenCalled();
        expect(scheduler.status(me).enabled).toBe(false);
    });

    test('a "Refresh" click during a run shares the same Spotify sync', async () => {
        // the click's sync waits on its list of playlists while the timer starts
        let reached;
        let release;
        const atGate = new Promise((resolve) => { reached = resolve; });
        const gate = new Promise((resolve) => { release = resolve; });
        const plain = global.fetch;
        global.fetch = jest.fn(async (url, options) => {
            if (String(url).includes('/me/playlists') && options.headers.Authorization === `Bearer AT-${me}`) {
                reached();
                await gate;
            }
            return plain(url, options);
        });

        const click = request(app).get('/api/playlists/spotify?refresh=true').set(asUser(me)).then((res) => res);
        await atGate;
        const runs = Promise.all([scheduler.runOnce(), scheduler.runOnce()]);
        release();
        const [res] = await Promise.all([click, runs]);

        expect(res.status).toBe(200);
        expect(res.body.synced).toBe(true);
        expect(playlistCalls()).toBe(2); // once per user
        expect(scheduler.status(me).last.spotify.status).toBe('ok');
    });
});

describe('errors', () => {
    test('revoked Spotify access: stopped for this account until it logs in again', async () => {
        userModel.saveTokens(me, 'spotify', { accessToken: 'OLD', refreshToken: 'RT', expiresIn: 1 }); // to refresh
        fake.state.tokenResponse = () => jsonResponse({ error: 'invalid_grant', error_description: 'Refresh token revoked' }, 400);

        await scheduler.runOnce();
        expect(scheduler.status(me)).toMatchObject({ spotifyReconnect: true, last: { spotify: { status: 'reconnect' } } });
        expect(scheduler.status(other)).toMatchObject({ spotifyReconnect: false, last: { spotify: { status: 'ok' } } });
        expect((await status().expect(200)).body.spotifyReconnect).toBe(true);

        const tokenCalls = () => fake.state.calls.filter((u) => u.includes('accounts.spotify.com')).length;
        const before = tokenCalls();
        await scheduler.runOnce();
        expect(tokenCalls()).toBe(before); // not tried again
        expect(scheduler.status(me).last.spotify.status).toBe('reconnect');

        // logged in again
        userModel.saveTokens(me, 'spotify', { accessToken: 'NEW', refreshToken: 'RT2', expiresIn: 3600 });
        expect(scheduler.status(me).spotifyReconnect).toBe(false);
        await scheduler.runOnce();
        expect(scheduler.status(me).last.spotify.status).toBe('ok');
    });

    test('access token rejected by Spotify: paused until it changes', async () => {
        fake.state.tokenResponse = () => jsonResponse({ access_token: `AT-${me}`, expires_in: 3600 });
        global.fetch = jest.fn(async (url, options) => {
            // only the first user's calls are rejected
            if (String(url).startsWith('https://api.spotify.com') && options.headers.Authorization === `Bearer AT-${me}`) {
                return jsonResponse({ error: { status: 401 } }, 401);
            }
            return fake.fetch(url, options);
        });
        await scheduler.runOnce();
        expect(scheduler.status(me)).toMatchObject({ spotifyReconnect: true, last: { spotify: { status: 'reconnect' } } });
        expect(scheduler.status(other).last.spotify.status).toBe('ok');
    });

    test('another Spotify error is tried again at the next run', async () => {
        fake.state.items.p1 = 500;
        global.fetch = jest.fn(async (url, options) => (String(url).includes('/me/playlists')
            ? jsonResponse({ error: { status: 503 } }, 503)
            : fake.fetch(url, options)));
        await scheduler.runOnce();
        expect(scheduler.status(me)).toMatchObject({ spotifyReconnect: false, last: { spotify: { status: 'error' } } });

        global.fetch = fake.fetch;
        fake.state.items.p1 = [trackItem('t1')];
        await scheduler.runOnce();
        expect(scheduler.status(me).last.spotify.status).toBe('ok');
    });

    test('SoundCloud error: not tried again before an hour', async () => {
        jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
        userModel.deleteTokens(other, 'spotify');
        soundcloudSources.setProfile(other, 'https://soundcloud.com/dj');
        const getProfile = jest.spyOn(soundcloud, 'getProfile').mockRejectedValue(new Error('SoundCloud is down'));

        scheduler.start('20');
        await jest.advanceTimersByTimeAsync(20 * MINUTE);
        expect(getProfile).toHaveBeenCalledTimes(1);
        expect(scheduler.status(other).last).toMatchObject({ spotify: null, soundcloud: { status: 'error', error: 'SoundCloud is down' } });

        await jest.advanceTimersByTimeAsync(40 * MINUTE); // two runs within the hour
        expect(getProfile).toHaveBeenCalledTimes(1);
        expect(scheduler.status(other).last.soundcloud).toMatchObject({ status: 'waiting' });

        getProfile.mockResolvedValue({ id: 5, name: 'DJ', playlists: [], likes: [] });
        await jest.advanceTimersByTimeAsync(20 * MINUTE);
        expect(getProfile).toHaveBeenCalledTimes(2);
        expect(scheduler.status(other).last.soundcloud).toMatchObject({ status: 'ok', playlists: 1, failed: 0 });
    });
});

describe('"Refresh now" (POST /api/sync)', () => {
    const until = async (check) => {
        for (let i = 0; i < 100 && !check(); i++) await new Promise((resolve) => setImmediate(resolve));
    };

    test('syncs this account at once, in the background, without moving the timer', async () => {
        jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
        scheduler.start('60');
        const { nextRunAt } = scheduler.status(me);

        const res = await request(app).post('/api/sync').set(asUser(me)).expect(202);
        expect(res.body).toMatchObject({ enabled: true, running: true });
        await until(() => !scheduler.status(me).running);

        expect(scheduler.status(me)).toMatchObject({
            nextRunAt, running: false, last: { manual: true, spotify: { status: 'ok', changed: 1 } }
        });
        expect(scheduler.status(other).last).toBeNull(); // only this account
        expect(tokensSeen.every((t) => t === `Bearer AT-${me}`)).toBe(true);
    });

    test('works with the timer off', async () => {
        await request(app).post('/api/sync').set(asUser(me)).expect(202);
        await until(() => !scheduler.status(me).running);
        expect(scheduler.status(me)).toMatchObject({ enabled: false, last: { manual: true, spotify: { status: 'ok' } } });
    });

    test('shares a sync of the same account already going', async () => {
        const first = scheduler.refreshUser(me);
        const second = scheduler.refreshUser(me);
        expect(second).toBe(first);
        await Promise.all([first, scheduler.runOnce()]);
        expect(fake.state.calls.filter((u) => u.includes('/me/playlists')).length).toBe(2); // once per user
    });

    test('a SoundCloud error waiting for its next try is tried again', async () => {
        userModel.deleteTokens(me, 'spotify');
        soundcloudSources.setProfile(me, 'https://soundcloud.com/dj');
        const getProfile = jest.spyOn(soundcloud, 'getProfile').mockRejectedValue(new Error('SoundCloud is down'));
        await scheduler.runOnce();
        await scheduler.runOnce();
        expect(getProfile).toHaveBeenCalledTimes(1);
        expect(scheduler.status(me).last.soundcloud.status).toBe('waiting');

        getProfile.mockResolvedValue({ id: 5, name: 'DJ', playlists: [], likes: [] });
        await scheduler.refreshUser(me);
        expect(getProfile).toHaveBeenCalledTimes(2);
        expect(scheduler.status(me).last).toMatchObject({ manual: true, soundcloud: { status: 'ok' } });
    });
});
