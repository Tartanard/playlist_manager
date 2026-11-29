# Quick Start - Intégration SoundCloud

> ⚠️ **Document d'origine, périmé (2026-11-28)** : le code ne suit plus ce guide. Voir la section SoundCloud de
> `docs/04-api-integrations.md` (liens seuls en base, contenu en mémoire).

Guide rapide pour démarrer avec SoundCloud dans le projet.

## Installation (1 minute)

```bash
# Backend
cd backend
npm install soundcloud-core
```

## Configuration minimale (2 minutes)

### 1. Ajouter dans `.env`

```env
SOUNDCLOUD_OFFICIAL_ONLY=false
SOUNDCLOUD_CACHE_TTL=900
```

### 2. Créer le service minimal

Créer `backend/src/services/soundcloudService.js` :

```javascript
const { SoundCloudClient } = require('soundcloud-core');

class SoundCloudService {
    constructor() {
        this.client = new SoundCloudClient();
    }

    async getPlaylist(url) {
        const playlist = await this.client.getPlaylist({
            url,
            limit: 'max'
        });

        return {
            platform: 'soundcloud',
            name: playlist.title,
            trackCount: playlist.trackCount,
            tracks: playlist.tracks.map(track => ({
                title: track.title,
                artist: track.user?.username || 'Unknown',
                duration: track.duration,
                artworkUrl: track.artwork_url,
                permalinkUrl: track.permalink_url
            }))
        };
    }
}

module.exports = new SoundCloudService();
```

### 3. Créer la route

Créer `backend/src/routes/soundcloud.js` :

```javascript
const express = require('express');
const router = express.Router();
const soundcloudService = require('../services/soundcloudService');

router.get('/playlist', async (req, res) => {
    const { url } = req.query;

    if (!url) {
        return res.status(400).json({ error: 'Missing url parameter' });
    }

    try {
        const playlist = await soundcloudService.getPlaylist(url);
        res.json({ success: true, data: playlist });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
```

### 4. Enregistrer la route

Dans `backend/src/server.js` :

```javascript
const soundcloudRoutes = require('./routes/soundcloud');
app.use('/api/soundcloud', soundcloudRoutes);
```

## Test (30 secondes)

### Via curl :

```bash
curl "http://localhost:4000/api/soundcloud/playlist?url=https://soundcloud.com/user/sets/playlist-name"
```

### Via Postman :

```
GET http://localhost:4000/api/soundcloud/playlist?url=https://soundcloud.com/user/sets/playlist-name
```

Réponse attendue :

```json
{
  "success": true,
  "data": {
    "platform": "soundcloud",
    "name": "My Playlist",
    "trackCount": 42,
    "tracks": [
      {
        "title": "Track Name",
        "artist": "Artist Name",
        "duration": 240000,
        "artworkUrl": "https://...",
        "permalinkUrl": "https://soundcloud.com/..."
      }
    ]
  }
}
```

## Frontend minimal (3 minutes)

```typescript
// frontend/src/lib/api/soundcloud.ts
export async function fetchSoundCloudPlaylist(url: string) {
    const params = new URLSearchParams({ url });
    const response = await fetch(`/api/soundcloud/playlist?${params}`);

    if (!response.ok) {
        throw new Error('Failed to fetch playlist');
    }

    const { data } = await response.json();
    return data;
}
```

```tsx
// frontend/src/components/SoundCloudImport.tsx
import { useState } from 'react';
import { fetchSoundCloudPlaylist } from '@/lib/api/soundcloud';

export function SoundCloudImport() {
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);

    const handleImport = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            const playlist = await fetchSoundCloudPlaylist(url);
            console.log('Imported:', playlist);
            alert(`Imported ${playlist.trackCount} tracks!`);
        } catch (error) {
            alert('Error: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleImport}>
            <input
                type="url"
                placeholder="https://soundcloud.com/user/sets/playlist"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
            />
            <button type="submit" disabled={loading}>
                {loading ? 'Importing...' : 'Import'}
            </button>
        </form>
    );
}
```

## C'est tout ! 🎉

Vous avez maintenant une intégration SoundCloud fonctionnelle en **moins de 10 minutes**.

## Prochaines étapes

1. **Ajouter le fallback Widget API** (voir `08-soundcloud-integration.md`)
2. **Implémenter le cache** pour éviter les appels répétés
3. **Stocker en base de données** les playlists importées
4. **Ajouter rate limiting** pour protéger votre API

## Ressources

- Documentation complète : `08-soundcloud-integration.md`
- API Reference : `04-api-integrations.md` (section SoundCloud)
- Package npm : https://github.com/BlazeInferno64/soundcloud-core

## Dépannage

**Erreur : "Failed to fetch playlist"**
- Vérifier que l'URL est bien une playlist SoundCloud (`/sets/`)
- Vérifier que la playlist est publique
- Essayer avec le fallback Widget API (`?official=true`)

**Erreur : "Cannot find module 'soundcloud-core'"**
- Vérifier que le package est bien installé : `npm list soundcloud-core`
- Réinstaller si nécessaire : `npm install soundcloud-core`

**Pas de tracks retournés**
- Vérifier que la playlist contient bien des morceaux
- Vérifier la console backend pour les logs d'erreur
