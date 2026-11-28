# Guide d'implémentation SoundCloud

> ⚠️ **Document d'origine, périmé (2026-11-28)** : le code ne suit plus ce guide. Voir la section SoundCloud de
> `PLAN/04-api-integrations.md` (liens seuls en base, contenu en mémoire).

## Vue d'ensemble

Ce guide détaille l'implémentation complète de SoundCloud dans le projet, en utilisant une approche hybride avec `soundcloud-core` (unofficial API) et un fallback vers Widget/oEmbed API (officiel).

---

## 1. Installation des dépendances

```bash
# Backend
cd backend
npm install soundcloud-core
```

Pas de dépendance supplémentaire pour Widget API (chargé via CDN côté frontend).

---

## 2. Configuration Backend

### A. Variables d'environnement

Ajouter dans `backend/.env` :

```env
# SoundCloud Configuration
SOUNDCLOUD_OFFICIAL_ONLY=false  # true = force Widget API uniquement (légal)
SOUNDCLOUD_CACHE_TTL=900        # 15 minutes (en secondes)
```

### B. Service SoundCloud

Créer `backend/src/services/soundcloudService.js` :

```javascript
const { SoundCloudClient } = require('soundcloud-core');

class SoundCloudService {
    constructor() {
        this.client = new SoundCloudClient();
        this.preferOfficial = process.env.SOUNDCLOUD_OFFICIAL_ONLY === 'true';
        this.cache = new Map(); // Cache simple en mémoire
        this.cacheTTL = parseInt(process.env.SOUNDCLOUD_CACHE_TTL || '900') * 1000;
    }

    /**
     * Récupère une playlist SoundCloud
     * @param {string} url - URL de la playlist SoundCloud
     * @param {boolean} forceOfficial - Force l'utilisation de Widget API
     * @returns {Promise<Object>} Données de la playlist
     */
    async getPlaylist(url, forceOfficial = false) {
        // Vérifier le cache
        const cached = this.getFromCache(url);
        if (cached) {
            console.log(`[SoundCloud] Cache hit for ${url}`);
            return cached;
        }

        // Choisir la méthode
        const useOfficial = this.preferOfficial || forceOfficial;

        try {
            let result;
            if (useOfficial) {
                result = await this.getPlaylistViaWidget(url);
            } else {
                try {
                    result = await this.getPlaylistUnofficial(url);
                } catch (unofficialError) {
                    console.warn('[SoundCloud] Unofficial API failed, falling back to Widget API:', unofficialError.message);
                    result = await this.getPlaylistViaWidget(url);
                }
            }

            // Mettre en cache
            this.setCache(url, result);
            return result;

        } catch (error) {
            console.error('[SoundCloud] Failed to fetch playlist:', error);
            throw new Error(`Unable to fetch SoundCloud playlist: ${error.message}`);
        }
    }

    /**
     * Méthode 1: soundcloud-core (unofficial)
     */
    async getPlaylistUnofficial(url) {
        console.log(`[SoundCloud] Fetching via soundcloud-core: ${url}`);

        const playlist = await this.client.getPlaylist({
            url,
            limit: 'max' // Récupère tous les morceaux
        });

        return {
            method: 'unofficial',
            platform: 'soundcloud',
            id: this.extractPlaylistId(url),
            externalId: this.extractPlaylistId(url),
            name: playlist.title,
            description: playlist.description || '',
            imageUrl: playlist.artwork_url || playlist.tracks[0]?.artwork_url || null,
            trackCount: playlist.trackCount,
            author: playlist.user?.username || 'Unknown',
            permalink: playlist.permalink_url,
            tracks: playlist.tracks.map((track, index) => ({
                position: index + 1,
                title: track.title,
                artist: track.user?.username || 'Unknown',
                duration: track.duration, // en millisecondes
                artworkUrl: track.artwork_url?.replace('-large', '-t500x500') || null, // Meilleure qualité
                permalinkUrl: track.permalink_url,
                genre: track.genre || null,
                createdAt: track.created_at,
                platform: 'soundcloud',
                externalId: String(track.id)
            }))
        };
    }

    /**
     * Méthode 2: Widget/oEmbed API (official)
     */
    async getPlaylistViaWidget(url) {
        console.log(`[SoundCloud] Fetching via oEmbed API: ${url}`);

        const oembedUrl = new URL('https://soundcloud.com/oembed');
        oembedUrl.searchParams.set('url', url);
        oembedUrl.searchParams.set('format', 'json');
        oembedUrl.searchParams.set('maxwidth', '800');
        oembedUrl.searchParams.set('maxheight', '600');

        const response = await fetch(oembedUrl.toString());

        if (!response.ok) {
            throw new Error(`oEmbed API error: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();

        // Note: Widget API ne retourne pas la liste des tracks directement
        // Il faut que le frontend utilise SC.Widget pour les extraire
        return {
            method: 'widget',
            platform: 'soundcloud',
            id: this.extractPlaylistId(url),
            externalId: this.extractPlaylistId(url),
            name: data.title,
            description: data.description || '',
            imageUrl: data.thumbnail_url,
            author: data.author_name,
            embedHtml: data.html,
            permalink: url,
            // Les tracks seront extraits côté frontend via Widget API
            requiresFrontendExtraction: true
        };
    }

    /**
     * Récupère les métadonnées d'un track seul
     */
    async getTrack(url) {
        const cached = this.getFromCache(url);
        if (cached) return cached;

        try {
            const track = await this.client.getMetaData({ url });

            const result = {
                platform: 'soundcloud',
                externalId: String(track.id),
                title: track.title,
                artist: track.user?.username || 'Unknown',
                duration: track.duration,
                artworkUrl: track.artwork_url?.replace('-large', '-t500x500') || null,
                permalinkUrl: track.permalink_url,
                genre: track.genre || null,
                createdAt: track.created_at
            };

            this.setCache(url, result);
            return result;

        } catch (error) {
            throw new Error(`Unable to fetch SoundCloud track: ${error.message}`);
        }
    }

    /**
     * Extrait l'ID de playlist depuis l'URL
     */
    extractPlaylistId(url) {
        // Exemple: https://soundcloud.com/user/sets/playlist-name
        const match = url.match(/soundcloud\.com\/([^\/]+)\/sets\/([^\/\?]+)/);
        if (match) {
            return `${match[1]}_${match[2]}`;
        }
        return url; // Fallback
    }

    /**
     * Cache simple
     */
    getFromCache(key) {
        const cached = this.cache.get(key);
        if (!cached) return null;

        const now = Date.now();
        if (now - cached.timestamp > this.cacheTTL) {
            this.cache.delete(key);
            return null;
        }

        return cached.data;
    }

    setCache(key, data) {
        this.cache.set(key, {
            data,
            timestamp: Date.now()
        });
    }

    /**
     * Vide le cache
     */
    clearCache() {
        this.cache.clear();
    }
}

module.exports = new SoundCloudService();
```

---

## 3. Routes Backend

Créer `backend/src/routes/soundcloud.js` :

```javascript
const express = require('express');
const router = express.Router();
const soundcloudService = require('../services/soundcloudService');
const authMiddleware = require('../middleware/auth'); // Middleware d'authentification

/**
 * GET /api/soundcloud/playlist
 * Récupère une playlist SoundCloud
 * Query params:
 *   - url: URL de la playlist SoundCloud (required)
 *   - official: Force l'utilisation de Widget API (optional, default: false)
 */
router.get('/playlist', authMiddleware, async (req, res) => {
    const { url, official } = req.query;

    if (!url) {
        return res.status(400).json({
            error: 'Missing required parameter: url'
        });
    }

    // Validation basique de l'URL
    if (!url.includes('soundcloud.com')) {
        return res.status(400).json({
            error: 'Invalid SoundCloud URL'
        });
    }

    try {
        const forceOfficial = official === 'true';
        const playlist = await soundcloudService.getPlaylist(url, forceOfficial);

        res.json({
            success: true,
            data: playlist
        });

    } catch (error) {
        console.error('[API] SoundCloud playlist error:', error);
        res.status(500).json({
            error: 'Failed to fetch SoundCloud playlist',
            message: error.message
        });
    }
});

/**
 * GET /api/soundcloud/track
 * Récupère un track SoundCloud
 * Query params:
 *   - url: URL du track SoundCloud (required)
 */
router.get('/track', authMiddleware, async (req, res) => {
    const { url } = req.query;

    if (!url) {
        return res.status(400).json({
            error: 'Missing required parameter: url'
        });
    }

    if (!url.includes('soundcloud.com')) {
        return res.status(400).json({
            error: 'Invalid SoundCloud URL'
        });
    }

    try {
        const track = await soundcloudService.getTrack(url);

        res.json({
            success: true,
            data: track
        });

    } catch (error) {
        console.error('[API] SoundCloud track error:', error);
        res.status(500).json({
            error: 'Failed to fetch SoundCloud track',
            message: error.message
        });
    }
});

/**
 * POST /api/soundcloud/clear-cache
 * Vide le cache SoundCloud
 */
router.post('/clear-cache', authMiddleware, (req, res) => {
    soundcloudService.clearCache();
    res.json({
        success: true,
        message: 'SoundCloud cache cleared'
    });
});

module.exports = router;
```

### Enregistrer les routes

Dans `backend/src/server.js` ou `app.js` :

```javascript
const soundcloudRoutes = require('./routes/soundcloud');

// ...

app.use('/api/soundcloud', soundcloudRoutes);
```

---

## 4. Configuration Frontend

### A. Helper pour Widget API

Créer `frontend/src/lib/soundcloud-widget.ts` :

```typescript
// Charge le script Widget API si pas déjà chargé
export function loadWidgetAPI(): Promise<void> {
    return new Promise((resolve, reject) => {
        if (window.SC && window.SC.Widget) {
            resolve();
            return;
        }

        const script = document.createElement('script');
        script.src = 'https://w.soundcloud.com/player/api.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load SoundCloud Widget API'));
        document.head.appendChild(script);
    });
}

/**
 * Extrait les tracks d'une playlist via Widget API
 */
export async function extractTracksFromWidget(embedHtml: string): Promise<any[]> {
    // Charger Widget API
    await loadWidgetAPI();

    return new Promise((resolve, reject) => {
        // Créer un container temporaire
        const container = document.createElement('div');
        container.style.display = 'none';
        container.innerHTML = embedHtml;
        document.body.appendChild(container);

        const iframe = container.querySelector('iframe');
        if (!iframe) {
            document.body.removeChild(container);
            reject(new Error('No iframe found in embed HTML'));
            return;
        }

        // Initialiser Widget
        const widget = window.SC.Widget(iframe);

        // Attendre que le widget soit prêt
        widget.bind(window.SC.Widget.Events.READY, () => {
            // Récupérer les tracks
            widget.getSounds((sounds: any[]) => {
                const tracks = sounds.map((track, index) => ({
                    position: index + 1,
                    title: track.title,
                    artist: track.user?.username || 'Unknown',
                    duration: track.duration,
                    artworkUrl: track.artwork_url?.replace('-large', '-t500x500') || null,
                    permalinkUrl: track.permalink_url,
                    platform: 'soundcloud',
                    externalId: String(track.id)
                }));

                // Nettoyage
                document.body.removeChild(container);

                resolve(tracks);
            });
        });

        widget.bind(window.SC.Widget.Events.ERROR, (error: any) => {
            document.body.removeChild(container);
            reject(error);
        });
    });
}

// Déclaration TypeScript pour Window
declare global {
    interface Window {
        SC: any;
    }
}
```

### B. API Client

Créer `frontend/src/lib/api/soundcloud.ts` :

```typescript
import { extractTracksFromWidget } from '../soundcloud-widget';

export interface SoundCloudPlaylist {
    method: 'unofficial' | 'widget';
    platform: 'soundcloud';
    id: string;
    name: string;
    description: string;
    imageUrl: string | null;
    trackCount?: number;
    author: string;
    permalink: string;
    tracks?: any[];
    embedHtml?: string;
    requiresFrontendExtraction?: boolean;
}

export async function fetchSoundCloudPlaylist(url: string, forceOfficial = false): Promise<SoundCloudPlaylist> {
    const params = new URLSearchParams({ url });
    if (forceOfficial) {
        params.set('official', 'true');
    }

    const response = await fetch(`/api/soundcloud/playlist?${params}`, {
        credentials: 'include'
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to fetch playlist');
    }

    const { data } = await response.json();

    // Si la méthode est Widget API, extraire les tracks côté frontend
    if (data.method === 'widget' && data.embedHtml) {
        try {
            const tracks = await extractTracksFromWidget(data.embedHtml);
            data.tracks = tracks;
            data.trackCount = tracks.length;
        } catch (error) {
            console.error('Failed to extract tracks from widget:', error);
            // Continuer sans les tracks (l'utilisateur peut réessayer)
        }
    }

    return data;
}

export async function fetchSoundCloudTrack(url: string) {
    const params = new URLSearchParams({ url });

    const response = await fetch(`/api/soundcloud/track?${params}`, {
        credentials: 'include'
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to fetch track');
    }

    const { data } = await response.json();
    return data;
}
```

---

## 5. Composants Frontend

### Composant d'import de playlist SoundCloud

Créer `frontend/src/components/SoundCloudImport.tsx` :

```tsx
import { useState } from 'react';
import { fetchSoundCloudPlaylist } from '@/lib/api/soundcloud';

export function SoundCloudImport({ onImport }: { onImport: (playlist: any) => void }) {
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleImport = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            const playlist = await fetchSoundCloudPlaylist(url);
            onImport(playlist);
            setUrl('');
        } catch (err: any) {
            setError(err.message || 'Failed to import playlist');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="soundcloud-import">
            <form onSubmit={handleImport}>
                <input
                    type="url"
                    placeholder="https://soundcloud.com/user/sets/playlist-name"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    required
                    disabled={loading}
                />
                <button type="submit" disabled={loading || !url}>
                    {loading ? 'Importing...' : 'Import SoundCloud Playlist'}
                </button>
            </form>

            {error && (
                <div className="error">
                    {error}
                </div>
            )}
        </div>
    );
}
```

---

## 6. Intégration Database

Les playlists et tracks SoundCloud utilisent les mêmes tables que Spotify/YouTube. Pas de modification structurelle nécessaire.

### Exemple de sauvegarde en DB

```javascript
// backend/src/controllers/playlistController.js
const db = require('../config/database');
const soundcloudService = require('../services/soundcloudService');

async function importSoundCloudPlaylist(req, res) {
    const { url } = req.body;
    const userId = req.user.id;

    try {
        // 1. Récupérer depuis SoundCloud
        const playlistData = await soundcloudService.getPlaylist(url);

        // 2. Vérifier si existe déjà
        const existing = db.prepare(`
            SELECT id FROM playlists
            WHERE user_id = ? AND platform = 'soundcloud' AND external_id = ?
        `).get(userId, playlistData.externalId);

        if (existing) {
            return res.status(409).json({
                error: 'Playlist already imported',
                playlistId: existing.id
            });
        }

        // 3. Insérer la playlist
        const insertPlaylist = db.prepare(`
            INSERT INTO playlists (user_id, platform, external_id, name, description, image_url, track_count, last_synced_at)
            VALUES (?, 'soundcloud', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `);

        const playlistResult = insertPlaylist.run(
            userId,
            playlistData.externalId,
            playlistData.name,
            playlistData.description,
            playlistData.imageUrl,
            playlistData.trackCount
        );

        const playlistId = playlistResult.lastInsertRowid;

        // 4. Insérer les tracks
        if (playlistData.tracks && playlistData.tracks.length > 0) {
            const insertTrack = db.prepare(`
                INSERT OR IGNORE INTO tracks (platform, external_id, title, artist, duration_ms, image_url, external_url)
                VALUES ('soundcloud', ?, ?, ?, ?, ?, ?)
            `);

            const insertPlaylistTrack = db.prepare(`
                INSERT INTO playlist_tracks (playlist_id, track_id, position)
                VALUES (?, ?, ?)
            `);

            for (const track of playlistData.tracks) {
                // Insérer le track
                insertTrack.run(
                    track.externalId,
                    track.title,
                    track.artist,
                    track.duration,
                    track.artworkUrl,
                    track.permalinkUrl
                );

                // Récupérer l'ID du track
                const trackRow = db.prepare(`
                    SELECT id FROM tracks WHERE platform = 'soundcloud' AND external_id = ?
                `).get(track.externalId);

                // Lier à la playlist
                insertPlaylistTrack.run(playlistId, trackRow.id, track.position);
            }
        }

        res.json({
            success: true,
            playlistId,
            message: 'SoundCloud playlist imported successfully'
        });

    } catch (error) {
        console.error('[Import] Error:', error);
        res.status(500).json({
            error: 'Failed to import playlist',
            message: error.message
        });
    }
}

module.exports = { importSoundCloudPlaylist };
```

---

## 7. Tests

### Test du service

Créer `backend/tests/soundcloud.test.js` :

```javascript
const soundcloudService = require('../src/services/soundcloudService');

describe('SoundCloud Service', () => {
    test('should fetch playlist via unofficial API', async () => {
        const url = 'https://soundcloud.com/example/sets/test-playlist';
        const playlist = await soundcloudService.getPlaylist(url);

        expect(playlist).toHaveProperty('name');
        expect(playlist).toHaveProperty('tracks');
        expect(playlist.platform).toBe('soundcloud');
    }, 30000); // 30s timeout

    test('should fetch playlist via Widget API', async () => {
        const url = 'https://soundcloud.com/example/sets/test-playlist';
        const playlist = await soundcloudService.getPlaylist(url, true); // Force official

        expect(playlist.method).toBe('widget');
        expect(playlist).toHaveProperty('embedHtml');
    }, 30000);

    test('should cache results', async () => {
        const url = 'https://soundcloud.com/example/sets/test-playlist';

        const start1 = Date.now();
        await soundcloudService.getPlaylist(url);
        const time1 = Date.now() - start1;

        const start2 = Date.now();
        await soundcloudService.getPlaylist(url);
        const time2 = Date.now() - start2;

        // La deuxième requête doit être plus rapide (cache hit)
        expect(time2).toBeLessThan(time1);
    }, 30000);
});
```

---

## 8. Déploiement

### Variables d'environnement production

```env
# Production .env
SOUNDCLOUD_OFFICIAL_ONLY=false
SOUNDCLOUD_CACHE_TTL=900
```

Pour un usage commercial, considérer :
```env
SOUNDCLOUD_OFFICIAL_ONLY=true  # Force Widget API (légal)
```

---

## 9. Monitoring et Logs

### Exemple de logging structuré

```javascript
const winston = require('winston');

const logger = winston.createLogger({
    level: 'info',
    format: winston.format.json(),
    transports: [
        new winston.transports.File({ filename: 'soundcloud-errors.log', level: 'error' }),
        new winston.transports.File({ filename: 'soundcloud.log' })
    ]
});

// Dans soundcloudService.js
logger.info('[SoundCloud] Fetching playlist', { url, method: 'unofficial' });
logger.error('[SoundCloud] Failed to fetch', { url, error: error.message });
```

---

## 10. Migration vers API officielle (futur)

Si vous obtenez accès à l'API officielle :

```bash
npm install soundcloud-api-ts
```

Remplacer dans `soundcloudService.js` :

```javascript
const { SoundCloudAPI } = require('soundcloud-api-ts');

class SoundCloudService {
    constructor() {
        this.api = new SoundCloudAPI({
            clientId: process.env.SOUNDCLOUD_CLIENT_ID,
            clientSecret: process.env.SOUNDCLOUD_CLIENT_SECRET,
            redirectUri: process.env.SOUNDCLOUD_REDIRECT_URI
        });
    }

    async getUserPlaylists(accessToken) {
        // Utiliser l'API officielle
        const playlists = await this.api.getPlaylists(accessToken);
        return playlists;
    }
}
```

Le reste de l'architecture reste compatible !

---

## Résumé

✅ **Installation** : `npm install soundcloud-core`
✅ **Service Backend** : Hybride unofficial + Widget fallback
✅ **Routes API** : `/api/soundcloud/playlist` et `/api/soundcloud/track`
✅ **Frontend** : Widget API helper pour extraction tracks
✅ **Database** : Réutilise les tables existantes
✅ **Cache** : 15 minutes par défaut
✅ **Légal** : Option Widget API pour usage commercial

L'intégration SoundCloud est maintenant prête pour le MVP ! 🎉
