require('../helpers/env');
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');
const userModel = require('../../src/models/userModel');
const playlistModel = require('../../src/models/playlistModel');
const { fold } = require('../../src/utils/text');

const asUser = (id) => ({ 'x-internal-secret': 'test-internal-secret', 'x-user-id': String(id) });
const search = (userId, q) => request(app).get('/api/playlists/search').query({ q }).set(asUser(userId));

let me;
let other;

const track = (id, title, artist, position = 0, addedAt = '2026-01-01T00:00:00Z') =>
    ({ externalId: id, title, artist, position, addedAt });

function seed(userId, playlists) {
    playlistModel.syncPlaylists(
        userId,
        'spotify',
        playlists.map((p) => ({ externalId: p.id, name: p.name, trackCount: p.tracks.length, isOwner: true }))
    );
    for (const p of playlists) {
        const row = playlistModel.findRow(userId, 'spotify', p.id);
        playlistModel.replacePlaylistTracks(row.id, 'spotify', { accessible: true, tracks: p.tracks });
    }
}

beforeAll(() => {
    initDatabase();
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

beforeEach(() => {
    db.exec(`DELETE FROM playlist_tracks; DELETE FROM tracks; DELETE FROM playlists;
             DELETE FROM platform_syncs; DELETE FROM users;`);
    me = userModel.createUser('me@example.com', 'me');
    other = userModel.createUser('other@example.com', 'other');
});

afterAll(() => jest.restoreAllMocks());

describe('fold', () => {
    test('removes case, accents, ligatures and typographic apostrophes', () => {
        expect(fold('Éphémère ÇA Cœur L’été Straße')).toBe("ephemere ca coeur l'ete strasse");
        expect(fold(null)).toBe('');
    });

    test('keeps the marks of non-Latin scripts', () => {
        expect(fold('हिन्दी')).toBe('हिन्दी');
    });
});

describe('GET /api/playlists/search', () => {
    beforeEach(() => {
        seed(me, [
            {
                id: 'p1',
                name: 'Été à Paris',
                tracks: [track('t1', 'Éphémère', 'Zoé', 0), track('t2', '100% Pure_Love', 'AC/DC', 1)]
            },
            { id: 'p2', name: 'Workout', tracks: [track('t1', 'Éphémère', 'Zoé', 0), track('t3', "L’amour", 'Cœur')] }
        ]);
    });

    test('ignores case and accents, in both directions', async () => {
        for (const q of ['ete', 'ÉTÉ', 'été']) {
            const res = await search(me, q).expect(200);
            expect(res.body.playlists.map((p) => p.id)).toEqual(['p1']);
        }
        const res = await search(me, 'ephemere').expect(200);
        expect(res.body.tracks.map((t) => t.id)).toEqual(['t1']);
    });

    test('a track in several playlists is returned once, with all of them', async () => {
        const res = await search(me, 'zoe').expect(200);
        expect(res.body.totalTracks).toBe(1);
        expect(res.body.tracks[0].playlists).toEqual([
            { id: 'p1', name: 'Été à Paris' },
            { id: 'p2', name: 'Workout' }
        ]);
    });

    test('every word must match, across title and artist', async () => {
        expect((await search(me, 'zoe ephemere')).body.totalTracks).toBe(1);
        expect((await search(me, 'zoe amour')).body.totalTracks).toBe(0);
    });

    test('special characters are ordinary characters', async () => {
        for (const q of ['100%', 'pure_love', 'ac/dc', "l'amour", 'coeur']) {
            expect((await search(me, q).expect(200)).body.totalTracks).toBe(1);
        }
        for (const q of ['%', '_']) {
            expect((await search(me, q).expect(200)).body.totalTracks).toBe(1);
        }
        const res = await search(me, "'; DROP TABLE tracks; --").expect(200);
        expect(res.body.totalTracks).toBe(0);
        expect(db.prepare('SELECT COUNT(*) AS n FROM tracks').get().n).toBe(3);
    });

    test('a user never sees the playlists or tracks of another user', async () => {
        const res = await search(other, 'e').expect(200);
        expect(res.body).toMatchObject({ playlists: [], tracks: [], totalTracks: 0 });
    });

    test('needs the internal secret and a valid query', async () => {
        await request(app).get('/api/playlists/search?q=a').expect(401);
        await search(me, '   ').expect(400);
        await search(me, 'a'.repeat(101)).expect(400);
        await request(app).get('/api/playlists/search?q=a&q=b').set(asUser(me)).expect(400);
    });

    test('returns at most 200 tracks but counts them all', async () => {
        seed(other, [{ id: 'big', name: 'Big', tracks: Array.from({ length: 600 }, (_, i) => track(`b${i}`, `Song ${i}`, 'X', i)) }]);
        const res = await search(other, 'song').expect(200);
        expect(res.body.tracks).toHaveLength(200);
        expect(res.body.totalTracks).toBe(600);
        expect(playlistModel.getPlaylistTracks(playlistModel.findRow(other, 'spotify', 'big').id)).toHaveLength(600);
    });
});

describe('lastAddedAt', () => {
    test('is the newest added date, and null when Spotify gives none', () => {
        seed(me, [
            { id: 'p1', name: 'A', tracks: [track('t1', 'a', 'x', 0, '2025-01-01T00:00:00Z'), track('t2', 'b', 'x', 1, '2026-05-01T00:00:00Z')] },
            { id: 'p2', name: 'B', tracks: [track('t3', 'c', 'x', 0, null)] }
        ]);
        const byId = Object.fromEntries(playlistModel.listPlaylists(me, 'spotify').map((p) => [p.id, p.lastAddedAt]));
        expect(byId).toEqual({ p1: '2026-05-01T00:00:00Z', p2: null });
    });
});
