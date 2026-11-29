# Intégrations API

## 1. Spotify API

### Configuration OAuth 2.0
- **Flow** : Authorization Code Flow with PKCE
- **Scopes requis** :
  - `playlist-read-private` : Lire les playlists privées
  - `playlist-read-collaborative` : Lire les playlists collaboratives
  - `user-library-read` : Lire les morceaux likés
  - `user-read-email` : Récupérer l'email utilisateur

### Endpoints clés
```
GET https://api.spotify.com/v1/me/playlists
  → Récupère toutes les playlists de l'utilisateur (paginé, 50 max)

GET https://api.spotify.com/v1/playlists/{playlist_id}/items
  → Récupère les morceaux d'une playlist (paginé, 50 max, API 2026)
  → Development Mode : 403 sur les playlists seulement suivies (ni possédées, ni collaboratives)

GET https://api.spotify.com/v1/me/tracks
  → Récupère les morceaux likés (paginé, 50 max)

GET https://api.spotify.com/v1/me
  → Infos utilisateur
```

### Rate limits
- Utiliser les headers `Retry-After` en cas de 429 (4 essais max ; > 30 s ou `QUOTA_EXCEEDED` → erreur immédiate)

### Routes du backend (appelées par le BFF Next.js)
```
GET /api/playlists/spotify[?refresh=true]             → playlists (cache DB)
GET /api/playlists/spotify/:id/tracks[?refresh=true]  → une playlist et ses morceaux
GET /api/playlists/search?q=                          → recherche dans le cache (nom de playlist,
                                                        titre / artiste ; insensible aux accents ;
                                                        200 morceaux max, 100 caractères max)
```

### Données à extraire
```json
{
  "playlist": {
    "id": "spotify_id",
    "name": "Nom",
    "description": "Description",
    "images": [{"url": "..."}],
    "items": {"total": 42}
  },
  "track": {
    "id": "track_id",
    "name": "Titre",
    "artists": [{"name": "Artiste"}],
    "album": {"name": "Album", "images": [...]},
    "duration_ms": 240000,
    "external_ids": {"isrc": "USUM71703861"},
    "external_urls": {"spotify": "https://..."}
  }
}
```

---

## 2. YouTube Data API v3

### Configuration OAuth 2.0
- **Flow** : Authorization Code Flow
- **Scopes requis** :
  - `https://www.googleapis.com/auth/youtube.readonly` : Lecture complète

### Endpoints clés
```
GET https://www.googleapis.com/youtube/v3/playlists
  ?part=snippet,contentDetails
  &mine=true
  → Récupère les playlists de l'utilisateur

GET https://www.googleapis.com/youtube/v3/playlistItems
  ?part=snippet,contentDetails
  &playlistId={playlist_id}
  &maxResults=50
  → Récupère les vidéos d'une playlist (paginé, 50 max)

GET https://www.googleapis.com/youtube/v3/videos
  ?part=snippet,contentDetails
  &myRating=like
  → Récupère les vidéos likées
```

### Rate limits
- **Quota quotidien** : 10,000 unités par défaut
- Coût des requêtes :
  - playlists (mine=true) : 1 unité
  - playlistItems : 1 unité
  - videos : 1 unité

### Données à extraire
```json
{
  "playlist": {
    "id": "PLxxxxxx",
    "snippet": {
      "title": "Nom",
      "description": "Description",
      "thumbnails": {"high": {"url": "..."}}
    },
    "contentDetails": {"itemCount": 42}
  },
  "video": {
    "id": "dQw4w9WgXcQ",
    "snippet": {
      "title": "Titre - Artiste",
      "channelTitle": "Artiste",
      "thumbnails": {...}
    },
    "contentDetails": {"duration": "PT4M33S"}
  }
}
```

**Note** : YouTube n'a pas toujours l'ISRC, le matching sera basé sur le titre/artiste

---

## 3. SoundCloud API

> **Implémentation actuelle (2026-11-28)** : pas de compte. L'utilisateur colle le lien de son profil
> (likes + playlists publiques, créées et aimées) ou d'une playlist (lien secret pour une privée).
> **Seuls les liens sont en base** (`soundcloud_sources`) ; le contenu reste en mémoire et est relu au
> démarrage du backend ou avec « Refresh SoundCloud ». Routes `/api/playlists/soundcloud` (derrière le BFF).
> La connexion officielle (OAuth) demande un abonnement Artist Pro.

### ⚠️ IMPORTANT : Statut de l'API SoundCloud

**L'API publique SoundCloud a été fermée en 2021**. Pour le MVP, nous utilisons une **approche hybride** avec fallback légal.

### Solution retenue : soundcloud-core + Widget API

#### A. Méthode primaire : soundcloud-core (Unofficial)

- **Package npm** : `soundcloud-core`
- **Version** : 2.0.0 (mise à jour Sept 2026)
- **Statut** : Activement maintenu
- **GitHub** : https://github.com/BlazeInferno64/soundcloud-core
- **License** : MIT

**Avantages** :
- ✅ Auto-extraction du client_id (pas de configuration manuelle)
- ✅ Accès complet aux playlists publiques
- ✅ Récupération des tracks avec métadonnées
- ✅ API simple et moderne (Fetch native)
- ✅ Maintenu activement en 2026

**Inconvénients** :
- ⚠️ Utilise l'API non-officielle v2 de SoundCloud
- ⚠️ Violation potentielle des ToS
- ⚠️ Peut casser si SoundCloud modifie son API interne
- ⚠️ Pas de support officiel

**Installation** :
```bash
npm install soundcloud-core
```

**Utilisation** :
```javascript
const { SoundCloudClient } = require('soundcloud-core');

const client = new SoundCloudClient();

// Récupérer une playlist avec tous ses morceaux
const playlist = await client.getPlaylist({
    url: "https://soundcloud.com/user/sets/playlist-name",
    limit: "max" // ou nombre spécifique
});

console.log(playlist.title);        // Nom de la playlist
console.log(playlist.trackCount);   // Nombre de morceaux

// Itérer sur les tracks
playlist.tracks.forEach(track => {
    console.log(track.title);
    console.log(track.user.username);  // Artiste
    console.log(track.duration);       // Durée en ms
    console.log(track.artwork_url);    // Image
    console.log(track.permalink_url);  // URL SoundCloud
});

// Récupérer les métadonnées d'un seul morceau
const track = await client.getMetaData({
    url: "https://soundcloud.com/artist/track-name"
});
```

**Données disponibles** :
```javascript
{
  title: "Playlist Name",
  trackCount: 42,
  user: {
    username: "Artist Name",
    permalink_url: "https://soundcloud.com/artist"
  },
  tracks: [
    {
      title: "Track Title",
      duration: 240000,  // en millisecondes
      user: {
        username: "Artist Name"
      },
      artwork_url: "https://i1.sndcdn.com/...",
      permalink_url: "https://soundcloud.com/artist/track",
      genre: "Electronic",
      tag_list: "house techno",
      created_at: "2024/01/15 12:00:00 +0000"
    }
  ]
}
```

---

#### B. Méthode de fallback : Widget API + oEmbed (Officiel, 100% légal)

**APIs publiques SoundCloud** :
1. **oEmbed API** : `https://soundcloud.com/oembed`
2. **Widget API** : `https://w.soundcloud.com/player/api.js`

**Avantages** :
- ✅ 100% légal, conforme aux ToS
- ✅ Aucune authentification requise
- ✅ APIs officielles stables
- ✅ Peut extraire la liste des tracks d'une playlist

**Inconvénients** :
- ❌ Nécessite un iframe embed (traitement côté frontend)
- ❌ Ne peut pas accéler aux playlists privées
- ❌ Plus complexe à implémenter

**Utilisation oEmbed** (Backend) :
```javascript
async function getSoundCloudEmbed(playlistUrl) {
    const oembedUrl = new URL('https://soundcloud.com/oembed');
    oembedUrl.searchParams.set('url', playlistUrl);
    oembedUrl.searchParams.set('format', 'json');
    oembedUrl.searchParams.set('auto_play', 'false');

    const response = await fetch(oembedUrl);
    const data = await response.json();

    return {
        embedHtml: data.html,         // iframe embed
        title: data.title,
        author: data.author_name,
        thumbnail: data.thumbnail_url
    };
}
```

**Utilisation Widget API** (Frontend) :
```javascript
// Inclure le script Widget API
<script src="https://w.soundcloud.com/player/api.js"></script>

// Après insertion de l'iframe embed
const iframe = document.querySelector('iframe');
const widget = SC.Widget(iframe);

// Attendre que le widget soit prêt
widget.bind(SC.Widget.Events.READY, () => {
    // Récupérer tous les tracks de la playlist
    widget.getSounds((tracks) => {
        tracks.forEach(track => {
            console.log(track.title);
            console.log(track.user.username);
            console.log(track.duration);
            console.log(track.artwork_url);
            console.log(track.permalink_url);
        });

        // Envoyer au backend pour stockage
        saveTracksToBackend(tracks);
    });
});
```

---

### Configuration recommandée

#### Stratégie hybride avec fallback automatique

```javascript
// backend/services/soundcloudService.js
const { SoundCloudClient } = require('soundcloud-core');

class SoundCloudService {
    constructor() {
        this.client = new SoundCloudClient();
        this.preferOfficial = process.env.SOUNDCLOUD_OFFICIAL_ONLY === 'true';
    }

    async getPlaylist(url) {
        // Si mode officiel uniquement, retourner les données pour Widget API
        if (this.preferOfficial) {
            return this.getPlaylistViaWidget(url);
        }

        // Essayer soundcloud-core d'abord
        try {
            return await this.getPlaylistUnofficial(url);
        } catch (error) {
            console.warn('soundcloud-core failed, falling back to Widget API:', error.message);
            return this.getPlaylistViaWidget(url);
        }
    }

    async getPlaylistUnofficial(url) {
        const playlist = await this.client.getPlaylist({
            url,
            limit: 'max'
        });

        return {
            method: 'unofficial',
            title: playlist.title,
            trackCount: playlist.trackCount,
            tracks: playlist.tracks.map(track => ({
                title: track.title,
                artist: track.user?.username || 'Unknown',
                duration: track.duration,
                artworkUrl: track.artwork_url,
                permalinkUrl: track.permalink_url,
                platform: 'soundcloud'
            }))
        };
    }

    async getPlaylistViaWidget(url) {
        // Récupérer les données oEmbed
        const oembedUrl = new URL('https://soundcloud.com/oembed');
        oembedUrl.searchParams.set('url', url);
        oembedUrl.searchParams.set('format', 'json');

        const response = await fetch(oembedUrl);
        const data = await response.json();

        // Retourner les données pour traitement frontend
        return {
            method: 'widget',
            embedHtml: data.html,
            title: data.title,
            author: data.author_name,
            thumbnail: data.thumbnail_url,
            // Le frontend utilisera Widget API pour extraire les tracks
        };
    }
}

module.exports = new SoundCloudService();
```

**Variables d'environnement** :
```env
# .env
SOUNDCLOUD_OFFICIAL_ONLY=false  # true pour forcer Widget API uniquement
```

---

### Endpoints à implémenter

```
GET /api/playlists/soundcloud?url=https://soundcloud.com/...
  → Récupère une playlist SoundCloud (URL en paramètre)
  → Retourne : { method, title, tracks[] } ou { method, embedHtml, ... }

GET /api/tracks/soundcloud?url=https://soundcloud.com/...
  → Récupère les métadonnées d'un track
```

### Rate limits

**soundcloud-core (unofficial)** :
- Pas de limite documentée
- Utilise les mêmes endpoints que l'app web SoundCloud
- Risque de throttling si trop de requêtes

**Widget/oEmbed (official)** :
- Pas de limite stricte connue
- Usage raisonnable recommandé

**Recommandation** :
- Implémenter un cache de 15 minutes pour les playlists
- Limiter à 10 requêtes/minute par utilisateur

---

### Considérations légales

#### ⚠️ Risques de soundcloud-core
- **Violation des ToS** : L'utilisation de l'API non-officielle viole les conditions d'utilisation de SoundCloud
- **Risque de blocage** : SoundCloud pourrait bloquer l'accès ou modifier l'API
- **Pas de support** : Aucun recours en cas de problème

#### ✅ Sécurité du Widget/oEmbed
- **100% légal** : APIs publiques officielles
- **Stable** : Maintenu par SoundCloud
- **Pérenne** : Peu de risque de changement

#### Recommandation selon l'usage

| Type de projet | Solution recommandée |
|----------------|---------------------|
| Projet personnel/MVP | soundcloud-core (rapide, pratique) |
| Projet commercial | Widget/oEmbed (légal, sûr) |
| Projet open-source | Hybride avec config (laisser le choix) |

---

### Migration future vers API officielle

Si SoundCloud rouvre l'accès API ou si vous obtenez des credentials (via Artist Pro à $12/mois) :

**Package** : `soundcloud-api-ts`
- OAuth 2.1 complet avec PKCE
- Toutes les fonctionnalités officielles
- 100% conforme aux ToS

```bash
npm install soundcloud-api-ts
```

La structure actuelle permet de migrer facilement en remplaçant uniquement le `SoundCloudService`.

---

## Stratégie de gestion des APIs

### 1. Abstraction des services
Créer une interface commune pour tous les services :

```typescript
interface MusicPlatformService {
  authenticate(code: string): Promise<Tokens>
  refreshToken(refreshToken: string): Promise<Tokens>
  getUserPlaylists(): Promise<Playlist[]>
  getPlaylistTracks(playlistId: string): Promise<Track[]>
  getLikedTracks(): Promise<Track[]>
}
```

### 2. Gestion des erreurs
- Retry automatique sur erreurs 5xx (max 3 tentatives)
- Respect des rate limits avec exponential backoff
- Logging détaillé des erreurs API

### 3. Cache et optimisation
- Cache Redis (optionnel) ou en mémoire pour les tokens
- Cache SQLite pour les données playlists (TTL 15 min)
- Pagination automatique et transparente

### 4. Sécurité
- Stockage chiffré des tokens (crypto-js ou node crypto)
- Rotation automatique des tokens expirés
- Validation des redirect URIs OAuth
