require('../helpers/env');
process.env.RATE_LIMIT_SOUNDCLOUD_ADD = '2';
process.env.RATE_LIMIT_LOGIN = '3';
const request = require('supertest');

const db = require('../../src/config/database');
const { initDatabase } = require('../../src/db/init');
const app = require('../../src/app');

const SECRET = { 'x-internal-secret': 'test-internal-secret' };
const asUser = (id) => ({ ...SECRET, 'x-user-id': String(id) });
const addLink = (userId) => request(app).post('/api/playlists/soundcloud').set(asUser(userId)).send({ url: 'not a link' });

beforeAll(() => initDatabase());

describe('GET /health', () => {
    test('says the server and the database answer', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
    });

    test('answers 503 when the database cannot be read', async () => {
        const spy = jest.spyOn(db, 'prepare').mockImplementation(() => {
            throw new Error('disk gone');
        });
        const res = await request(app).get('/health');
        spy.mockRestore();
        expect(res.status).toBe(503);
        expect(res.body).toMatchObject({ status: 'error', database: 'error' });
    });
});

describe('rate limits', () => {
    test('SoundCloud links: limited per user, with Retry-After', async () => {
        expect((await addLink(1)).status).toBe(400);
        expect((await addLink(1)).status).toBe(400);
        const refused = await addLink(1);
        expect(refused.status).toBe(429);
        expect(refused.body).toMatchObject({ code: 'too_many_requests', retryAfter: 60 });
        expect(refused.headers['retry-after']).toBe('60');
        // another user is not affected
        expect((await addLink(2)).status).toBe(400);
    });

    test('login routes: limited globally, after the secret is checked', async () => {
        const callback = (headers) => request(app).get('/api/auth/spotify/callback').set(headers);
        for (let i = 0; i < 5; i++) expect((await callback({})).status).toBe(401);
        for (let i = 0; i < 3; i++) expect((await callback(SECRET)).status).toBe(400);
        expect((await callback(SECRET)).status).toBe(429);
    });
});
