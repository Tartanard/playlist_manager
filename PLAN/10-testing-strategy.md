# Stratégie de tests - Playlist Finder

## Vue d'ensemble

Cette documentation détaille la stratégie complète de tests pour le projet, couvrant les tests unitaires, d'intégration, E2E, et de performance.

---

## 1. Architecture de tests

```
Pyramide des tests
     /\
    /E2E\        5% - Tests End-to-End (Playwright)
   /------\
  /Integration\ 15% - Tests d'intégration (API, DB)
 /------------\
/   Unit Tests  \ 80% - Tests unitaires (Services, Utils)
/----------------\
```

### Répartition recommandée

- **80% Tests unitaires** : Logique métier, services, utilitaires
- **15% Tests d'intégration** : Routes API, interactions DB, services externes
- **5% Tests E2E** : Parcours utilisateur complets

---

## 2. Stack de tests

### Backend (Node.js/Express)

```json
{
  "devDependencies": {
    "jest": "^29.7.0",
    "supertest": "^6.3.3",
    "@types/jest": "^29.5.11",
    "ts-jest": "^29.1.1",
    "nock": "^13.5.0"
  }
}
```

**Outils** :
- **Jest** : Framework de tests principal
- **Supertest** : Tests HTTP/API
- **Nock** : Mock des appels API externes (Spotify, YouTube, SoundCloud)
- **better-sqlite3** : Utiliser DB en mémoire pour tests

### Frontend (Next.js)

```json
{
  "devDependencies": {
    "@testing-library/react": "^14.1.2",
    "@testing-library/jest-dom": "^6.1.5",
    "@testing-library/user-event": "^14.5.1",
    "@playwright/test": "^1.40.1",
    "jest-environment-jsdom": "^29.7.0"
  }
}
```

**Outils** :
- **Jest** + **React Testing Library** : Tests composants
- **Playwright** : Tests E2E
- **MSW** (Mock Service Worker) : Mock des requêtes API

---

## 3. Configuration Jest

### Backend : `backend/jest.config.js`

```javascript
module.exports = {
  testEnvironment: 'node',
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'src/**/*.{js,jsx}',
    '!src/**/*.test.{js,jsx}',
    '!src/server.js'
  ],
  coverageThreshold: {
    global: {
      statements: 70,
      branches: 60,
      functions: 70,
      lines: 70
    }
  },
  testMatch: [
    '**/__tests__/**/*.test.js',
    '**/*.test.js'
  ],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js']
};
```

### Frontend : `frontend/jest.config.js`

```javascript
const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  coverageThreshold: {
    global: {
      statements: 60,
      branches: 50,
      functions: 60,
      lines: 60
    }
  }
};

module.exports = createJestConfig(customJestConfig);
```

---

## 4. Tests unitaires (Backend)

### 4.1. Services - Spotify

**Fichier** : `backend/tests/services/spotifyService.test.js`

```javascript
const SpotifyService = require('../../src/services/spotifyService');
const nock = require('nock');

describe('SpotifyService', () => {
  let service;

  beforeEach(() => {
    service = new SpotifyService();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  describe('getUserPlaylists', () => {
    test('should fetch user playlists successfully', async () => {
      // Mock Spotify API
      nock('https://api.spotify.com')
        .get('/v1/me/playlists')
        .query({ limit: 50, offset: 0 })
        .reply(200, {
          items: [
            {
              id: 'playlist1',
              name: 'My Playlist',
              description: 'Test playlist',
              images: [{ url: 'https://example.com/img.jpg' }],
              tracks: { total: 10 }
            }
          ],
          next: null
        });

      const playlists = await service.getUserPlaylists('fake-access-token');

      expect(playlists).toHaveLength(1);
      expect(playlists[0].name).toBe('My Playlist');
      expect(playlists[0].tracks.total).toBe(10);
    });

    test('should handle pagination correctly', async () => {
      // Mock première page
      nock('https://api.spotify.com')
        .get('/v1/me/playlists')
        .query({ limit: 50, offset: 0 })
        .reply(200, {
          items: [{ id: '1', name: 'Playlist 1' }],
          next: 'https://api.spotify.com/v1/me/playlists?offset=50&limit=50'
        });

      // Mock deuxième page
      nock('https://api.spotify.com')
        .get('/v1/me/playlists')
        .query({ limit: 50, offset: 50 })
        .reply(200, {
          items: [{ id: '2', name: 'Playlist 2' }],
          next: null
        });

      const playlists = await service.getUserPlaylists('fake-token');

      expect(playlists).toHaveLength(2);
    });

    test('should handle API errors gracefully', async () => {
      nock('https://api.spotify.com')
        .get('/v1/me/playlists')
        .reply(401, { error: { message: 'Invalid access token' } });

      await expect(
        service.getUserPlaylists('invalid-token')
      ).rejects.toThrow('Invalid access token');
    });

    test('should retry on 429 rate limit', async () => {
      // Premier appel : rate limit
      nock('https://api.spotify.com')
        .get('/v1/me/playlists')
        .reply(429, {}, { 'Retry-After': '1' });

      // Deuxième appel : succès
      nock('https://api.spotify.com')
        .get('/v1/me/playlists')
        .reply(200, {
          items: [{ id: '1', name: 'Playlist' }],
          next: null
        });

      const playlists = await service.getUserPlaylists('token');

      expect(playlists).toHaveLength(1);
    });
  });

  describe('getPlaylistTracks', () => {
    test('should fetch playlist tracks', async () => {
      nock('https://api.spotify.com')
        .get('/v1/playlists/playlist123/tracks')
        .query({ limit: 100, offset: 0 })
        .reply(200, {
          items: [
            {
              track: {
                id: 'track1',
                name: 'Song Name',
                artists: [{ name: 'Artist Name' }],
                album: {
                  name: 'Album Name',
                  images: [{ url: 'img.jpg' }]
                },
                duration_ms: 240000,
                external_ids: { isrc: 'USRC12345' }
              }
            }
          ],
          next: null
        });

      const tracks = await service.getPlaylistTracks('playlist123', 'token');

      expect(tracks).toHaveLength(1);
      expect(tracks[0].name).toBe('Song Name');
      expect(tracks[0].artists[0].name).toBe('Artist Name');
    });
  });
});
```

### 4.2. Services - SoundCloud

**Fichier** : `backend/tests/services/soundcloudService.test.js`

```javascript
const SoundCloudService = require('../../src/services/soundcloudService');
const nock = require('nock');

describe('SoundCloudService', () => {
  let service;

  beforeEach(() => {
    service = new SoundCloudService();
    service.clearCache();
  });

  describe('getPlaylist - unofficial method', () => {
    test('should fetch playlist via soundcloud-core', async () => {
      const url = 'https://soundcloud.com/user/sets/test-playlist';

      // Note: soundcloud-core fait des appels réels
      // Pour tester, soit utiliser un mock de SoundCloudClient,
      // soit tester avec une vraie playlist publique

      const playlist = await service.getPlaylist(url);

      expect(playlist).toHaveProperty('platform', 'soundcloud');
      expect(playlist).toHaveProperty('name');
      expect(playlist).toHaveProperty('tracks');
      expect(Array.isArray(playlist.tracks)).toBe(true);
    }, 30000); // 30s timeout pour appel réel
  });

  describe('getPlaylist - widget method', () => {
    test('should fetch playlist via oEmbed API', async () => {
      const url = 'https://soundcloud.com/user/sets/test';

      // Mock oEmbed API
      nock('https://soundcloud.com')
        .get('/oembed')
        .query(true)
        .reply(200, {
          html: '<iframe src="..."></iframe>',
          title: 'Test Playlist',
          author_name: 'Test User',
          thumbnail_url: 'https://example.com/thumb.jpg'
        });

      const playlist = await service.getPlaylist(url, true); // Force official

      expect(playlist.method).toBe('widget');
      expect(playlist.name).toBe('Test Playlist');
      expect(playlist.author).toBe('Test User');
      expect(playlist.embedHtml).toContain('iframe');
    });

    test('should handle oEmbed API errors', async () => {
      nock('https://soundcloud.com')
        .get('/oembed')
        .query(true)
        .reply(404);

      await expect(
        service.getPlaylist('https://soundcloud.com/invalid', true)
      ).rejects.toThrow();
    });
  });

  describe('cache', () => {
    test('should cache playlist data', async () => {
      const url = 'https://soundcloud.com/test';

      nock('https://soundcloud.com')
        .get('/oembed')
        .query(true)
        .reply(200, {
          title: 'Cached Playlist',
          author_name: 'User',
          html: '<iframe></iframe>',
          thumbnail_url: 'img.jpg'
        });

      // Premier appel
      const result1 = await service.getPlaylist(url, true);

      // Deuxième appel (depuis cache, pas de nouveau mock nécessaire)
      const result2 = await service.getPlaylist(url, true);

      expect(result1).toEqual(result2);
      expect(nock.isDone()).toBe(true); // Vérifie qu'un seul appel a été fait
    });

    test('should expire cache after TTL', async () => {
      // Réduire TTL à 100ms pour le test
      service.cacheTTL = 100;

      const url = 'https://soundcloud.com/test';

      nock('https://soundcloud.com')
        .get('/oembed')
        .query(true)
        .times(2) // Autorise 2 appels
        .reply(200, {
          title: 'Playlist',
          author_name: 'User',
          html: '<iframe></iframe>',
          thumbnail_url: 'img.jpg'
        });

      // Premier appel
      await service.getPlaylist(url, true);

      // Attendre expiration du cache
      await new Promise(resolve => setTimeout(resolve, 150));

      // Deuxième appel (cache expiré, nouvel appel API)
      await service.getPlaylist(url, true);

      expect(nock.isDone()).toBe(true);
    });
  });
});
```

### 4.3. Utilitaires - Chiffrement

**Fichier** : `backend/tests/utils/encryption.test.js`

```javascript
const { encrypt, decrypt } = require('../../src/utils/encryption');

describe('Encryption', () => {
  test('should encrypt and decrypt text correctly', () => {
    const original = 'my-secret-token-12345';

    const encrypted = encrypt(original);
    const decrypted = decrypt(encrypted);

    expect(decrypted).toBe(original);
    expect(encrypted).not.toBe(original);
  });

  test('should produce different encrypted values for same input', () => {
    const original = 'same-text';

    const encrypted1 = encrypt(original);
    const encrypted2 = encrypt(original);

    // IV différent à chaque fois
    expect(encrypted1).not.toBe(encrypted2);

    // Mais décryptage identique
    expect(decrypt(encrypted1)).toBe(original);
    expect(decrypt(encrypted2)).toBe(original);
  });

  test('should throw error on invalid encrypted data', () => {
    expect(() => decrypt('invalid-data')).toThrow();
  });

  test('should handle special characters', () => {
    const original = 'token-with-émojis-🎵-and-spëcial-chàrs';

    const encrypted = encrypt(original);
    const decrypted = decrypt(encrypted);

    expect(decrypted).toBe(original);
  });
});
```

---

## 5. Tests d'intégration (Backend)

### 5.1. Routes API - Spotify

**Fichier** : `backend/tests/integration/spotify.routes.test.js`

```javascript
const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/database');

describe('Spotify Routes', () => {
  let authToken;
  let userId;

  beforeAll(async () => {
    // Setup DB de test
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE
      )
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        platform TEXT,
        access_token TEXT,
        refresh_token TEXT,
        expires_at DATETIME
      )
    `);

    // Créer utilisateur de test
    const result = db.prepare('INSERT INTO users (email) VALUES (?)').run('test@example.com');
    userId = result.lastInsertRowid;

    // Simuler session
    authToken = 'fake-jwt-token';
  });

  afterAll(() => {
    db.exec('DROP TABLE IF EXISTS users');
    db.exec('DROP TABLE IF EXISTS oauth_tokens');
  });

  describe('GET /api/playlists/spotify', () => {
    test('should return 401 without authentication', async () => {
      const response = await request(app)
        .get('/api/playlists/spotify');

      expect(response.status).toBe(401);
    });

    test('should return user playlists', async () => {
      // Mock du service Spotify
      // (utiliser dependency injection ou jest.mock)

      const response = await request(app)
        .get('/api/playlists/spotify')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('playlists');
      expect(Array.isArray(response.body.playlists)).toBe(true);
    });
  });
});
```

### 5.2. Routes API - SoundCloud

**Fichier** : `backend/tests/integration/soundcloud.routes.test.js`

```javascript
const request = require('supertest');
const app = require('../../src/app');
const nock = require('nock');

describe('SoundCloud Routes', () => {
  describe('GET /api/soundcloud/playlist', () => {
    test('should return 400 without url parameter', async () => {
      const response = await request(app)
        .get('/api/soundcloud/playlist');

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('url');
    });

    test('should return 400 with invalid url', async () => {
      const response = await request(app)
        .get('/api/soundcloud/playlist')
        .query({ url: 'https://youtube.com/invalid' });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid SoundCloud URL');
    });

    test('should fetch playlist via oEmbed API', async () => {
      const url = 'https://soundcloud.com/user/sets/test';

      nock('https://soundcloud.com')
        .get('/oembed')
        .query(true)
        .reply(200, {
          html: '<iframe src="test"></iframe>',
          title: 'Test Playlist',
          author_name: 'Test User',
          thumbnail_url: 'img.jpg'
        });

      const response = await request(app)
        .get('/api/soundcloud/playlist')
        .query({ url, official: 'true' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.name).toBe('Test Playlist');
    });

    test('should handle API errors gracefully', async () => {
      const url = 'https://soundcloud.com/user/sets/fail';

      nock('https://soundcloud.com')
        .get('/oembed')
        .query(true)
        .reply(500);

      const response = await request(app)
        .get('/api/soundcloud/playlist')
        .query({ url, official: 'true' });

      expect(response.status).toBe(500);
      expect(response.body.error).toBeDefined();
    });
  });

  describe('POST /api/soundcloud/clear-cache', () => {
    test('should clear cache successfully', async () => {
      const response = await request(app)
        .post('/api/soundcloud/clear-cache');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });
  });
});
```

---

## 6. Tests Frontend

### 6.1. Composants React

**Fichier** : `frontend/tests/components/SoundCloudImport.test.tsx`

```typescript
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SoundCloudImport } from '@/components/SoundCloudImport';

// Mock de l'API
jest.mock('@/lib/api/soundcloud', () => ({
  fetchSoundCloudPlaylist: jest.fn()
}));

import { fetchSoundCloudPlaylist } from '@/lib/api/soundcloud';

describe('SoundCloudImport', () => {
  const mockOnImport = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should render input and button', () => {
    render(<SoundCloudImport onImport={mockOnImport} />);

    expect(screen.getByPlaceholderText(/soundcloud.com/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /import/i })).toBeInTheDocument();
  });

  test('should handle successful import', async () => {
    const mockPlaylist = {
      name: 'Test Playlist',
      trackCount: 10,
      tracks: []
    };

    (fetchSoundCloudPlaylist as jest.Mock).mockResolvedValue(mockPlaylist);

    render(<SoundCloudImport onImport={mockOnImport} />);

    const input = screen.getByPlaceholderText(/soundcloud.com/i);
    const button = screen.getByRole('button', { name: /import/i });

    fireEvent.change(input, {
      target: { value: 'https://soundcloud.com/user/sets/test' }
    });

    fireEvent.click(button);

    await waitFor(() => {
      expect(mockOnImport).toHaveBeenCalledWith(mockPlaylist);
    });
  });

  test('should display error on failed import', async () => {
    (fetchSoundCloudPlaylist as jest.Mock).mockRejectedValue(
      new Error('Failed to fetch')
    );

    render(<SoundCloudImport onImport={mockOnImport} />);

    const input = screen.getByPlaceholderText(/soundcloud.com/i);
    const button = screen.getByRole('button', { name: /import/i });

    fireEvent.change(input, {
      target: { value: 'https://soundcloud.com/user/sets/test' }
    });

    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByText(/failed to fetch/i)).toBeInTheDocument();
    });
  });

  test('should disable button during loading', async () => {
    (fetchSoundCloudPlaylist as jest.Mock).mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve({}), 1000))
    );

    render(<SoundCloudImport onImport={mockOnImport} />);

    const input = screen.getByPlaceholderText(/soundcloud.com/i);
    const button = screen.getByRole('button', { name: /import/i });

    fireEvent.change(input, {
      target: { value: 'https://soundcloud.com/user/sets/test' }
    });

    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(screen.getByText(/importing/i)).toBeInTheDocument();
  });
});
```

---

## 7. Tests E2E (Playwright)

### 7.1. Configuration Playwright

**Fichier** : `frontend/playwright.config.ts`

```typescript
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
  },
});
```

### 7.2. Scénario E2E - Import SoundCloud

**Fichier** : `frontend/e2e/soundcloud-import.spec.ts`

```typescript
import { test, expect } from '@playwright/test';

test.describe('SoundCloud Import', () => {
  test('should import SoundCloud playlist successfully', async ({ page }) => {
    // Navigation
    await page.goto('/dashboard');

    // Cliquer sur "Add Playlist"
    await page.click('text=Add Playlist');

    // Sélectionner SoundCloud
    await page.click('text=SoundCloud');

    // Entrer URL
    await page.fill(
      'input[placeholder*="soundcloud"]',
      'https://soundcloud.com/test-user/sets/test-playlist'
    );

    // Soumettre
    await page.click('button:has-text("Import")');

    // Attendre le chargement
    await page.waitForSelector('text=Importing...', { state: 'hidden' });

    // Vérifier succès
    await expect(page.locator('text=Test Playlist')).toBeVisible();
    await expect(page.locator('text=10 tracks')).toBeVisible();
  });

  test('should show error for invalid URL', async ({ page }) => {
    await page.goto('/dashboard');
    await page.click('text=Add Playlist');
    await page.click('text=SoundCloud');

    await page.fill('input[placeholder*="soundcloud"]', 'invalid-url');
    await page.click('button:has-text("Import")');

    await expect(page.locator('text=Invalid URL')).toBeVisible();
  });
});
```

### 7.3. Scénario E2E - Création Meta-Playlist

**Fichier** : `frontend/e2e/meta-playlist.spec.ts`

```typescript
import { test, expect } from '@playwright/test';

test.describe('Meta Playlist', () => {
  test('should create meta-playlist from multiple platforms', async ({ page }) => {
    await page.goto('/dashboard');

    // Créer nouvelle meta-playlist
    await page.click('text=Create Meta Playlist');

    // Remplir formulaire
    await page.fill('input[name="name"]', 'My Mixed Playlist');
    await page.fill('textarea[name="description"]', 'Best tracks from all platforms');

    // Rechercher un morceau Spotify
    await page.fill('input[placeholder*="Search"]', 'Never Gonna Give You Up');
    await page.click('text=[Spotify] Never Gonna Give You Up');
    await page.click('button:has-text("Add")');

    // Rechercher un morceau SoundCloud
    await page.fill('input[placeholder*="Search"]', 'Electronic Track');
    await page.click('text=[SoundCloud] Electronic Track');
    await page.click('button:has-text("Add")');

    // Sauvegarder
    await page.click('button:has-text("Save Meta Playlist")');

    // Vérifier succès
    await expect(page.locator('text=My Mixed Playlist')).toBeVisible();
    await expect(page.locator('text=2 tracks')).toBeVisible();
    await expect(page.locator('[data-badge="Spotify"]')).toBeVisible();
    await expect(page.locator('[data-badge="SoundCloud"]')).toBeVisible();
  });
});
```

---

## 8. Tests de performance

### 8.1. Test de charge - Backend

**Fichier** : `backend/tests/performance/load.test.js`

```javascript
const autocannon = require('autocannon');

describe('Performance Tests', () => {
  test('should handle 100 concurrent requests', async () => {
    const result = await autocannon({
      url: 'http://localhost:4000/api/soundcloud/playlist',
      connections: 100,
      duration: 10,
      pipelining: 1,
      headers: {
        'content-type': 'application/json'
      },
      queries: {
        url: 'https://soundcloud.com/test/sets/playlist',
        official: 'true'
      }
    });

    // Vérifier que 95% des requêtes répondent en moins de 2s
    expect(result.latency.p95).toBeLessThan(2000);

    // Vérifier taux d'erreur < 1%
    const errorRate = (result.errors / result.requests.total) * 100;
    expect(errorRate).toBeLessThan(1);
  }, 30000);
});
```

### 8.2. Test Lighthouse - Frontend

**Fichier** : `frontend/tests/performance/lighthouse.test.js`

```javascript
const lighthouse = require('lighthouse');
const chromeLauncher = require('chrome-launcher');

describe('Lighthouse Performance', () => {
  test('should meet performance thresholds', async () => {
    const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless'] });
    const options = {
      logLevel: 'info',
      output: 'json',
      onlyCategories: ['performance', 'accessibility', 'best-practices'],
      port: chrome.port,
    };

    const runnerResult = await lighthouse('http://localhost:3000', options);

    await chrome.kill();

    const { lhr } = runnerResult;

    // Vérifier scores
    expect(lhr.categories.performance.score).toBeGreaterThan(0.8); // 80+
    expect(lhr.categories.accessibility.score).toBeGreaterThan(0.9); // 90+
    expect(lhr.categories['best-practices'].score).toBeGreaterThan(0.9); // 90+
  }, 60000);
});
```

---

## 9. Scripts NPM

### Backend : `backend/package.json`

```json
{
  "scripts": {
    "test": "jest",
    "test:watch": "jest --watch",
    "test:coverage": "jest --coverage",
    "test:integration": "jest --testPathPattern=integration",
    "test:unit": "jest --testPathPattern=services|utils",
    "test:performance": "jest --testPathPattern=performance"
  }
}
```

### Frontend : `frontend/package.json`

```json
{
  "scripts": {
    "test": "jest",
    "test:watch": "jest --watch",
    "test:coverage": "jest --coverage",
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui",
    "test:e2e:debug": "playwright test --debug",
    "test:lighthouse": "jest --testPathPattern=lighthouse"
  }
}
```

---

## 10. CI/CD - GitHub Actions

**Fichier** : `.github/workflows/test.yml`

```yaml
name: Tests

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  backend-tests:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install dependencies
        working-directory: ./backend
        run: npm ci

      - name: Run unit tests
        working-directory: ./backend
        run: npm run test:unit

      - name: Run integration tests
        working-directory: ./backend
        run: npm run test:integration

      - name: Upload coverage
        uses: codecov/codecov-action@v3
        with:
          directory: ./backend/coverage

  frontend-tests:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install dependencies
        working-directory: ./frontend
        run: npm ci

      - name: Run unit tests
        working-directory: ./frontend
        run: npm test

      - name: Install Playwright
        working-directory: ./frontend
        run: npx playwright install --with-deps

      - name: Run E2E tests
        working-directory: ./frontend
        run: npm run test:e2e

      - name: Upload Playwright report
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: playwright-report
          path: frontend/playwright-report/
```

---

## 11. Checklist de tests par Sprint

### Sprint 1 : Infrastructure
- [ ] Configuration Jest backend
- [ ] Configuration Jest frontend
- [ ] Setup base de données de test
- [ ] Premier test unitaire (utils)

### Sprint 2-3 : Spotify
- [ ] Tests SpotifyService.getUserPlaylists()
- [ ] Tests SpotifyService.getPlaylistTracks()
- [ ] Tests routes Spotify API
- [ ] Tests gestion des erreurs et retry

### Sprint 4 : Search & Detail
- [ ] Tests de recherche (fuzzy, accents)
- [ ] Tests de pagination
- [ ] Tests de tri
- [ ] Tests composant PlaylistDetail

### Sprint 5-6 : YouTube + SoundCloud
- [ ] Tests YouTubeService
- [ ] Tests SoundCloudService (unofficial + widget)
- [ ] Tests cache SoundCloud
- [ ] Tests routes SoundCloud API
- [ ] Tests composant SoundCloudImport
- [ ] Tests Widget API (frontend)

### Sprint 7-8 : Meta-playlists
- [ ] Tests création meta-playlist
- [ ] Tests ajout/retrait tracks
- [ ] Tests réorganisation (drag & drop)
- [ ] Tests E2E création meta-playlist

### Sprint 9 : Polish
- [ ] Tests performance (Lighthouse)
- [ ] Tests load (autocannon)
- [ ] Tests accessibilité
- [ ] Tests responsive (mobile)

### Sprint 10 : Déploiement
- [ ] Tests CI/CD
- [ ] Tests smoke en production
- [ ] Tests monitoring

---

## 12. Métriques de qualité

### Objectifs de couverture

| Type | Objectif |
|------|----------|
| Statements | 70% |
| Branches | 60% |
| Functions | 70% |
| Lines | 70% |

### KPIs à surveiller

- **Temps d'exécution des tests** : < 5 min (total)
- **Flakiness** : < 1% (tests instables)
- **Performance API** : p95 < 500ms
- **Performance Frontend** : Lighthouse > 80

---

## Résumé

✅ **Stack complète** : Jest + Supertest + Playwright + Nock
✅ **80-15-5** : Pyramide des tests respectée
✅ **CI/CD** : GitHub Actions configuré
✅ **Coverage** : Objectif 70%
✅ **E2E** : Scénarios utilisateur couverts
✅ **Performance** : Tests de charge et Lighthouse

Le banc de test est maintenant prêt pour accompagner le développement ! 🧪
