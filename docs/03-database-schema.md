# Schéma de base de données SQLite

## Tables principales

### 1. users
Stocke les informations utilisateur et tokens OAuth

```sql
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    username TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 2. oauth_tokens
Stocke les tokens OAuth pour chaque plateforme (chiffrés)

**Note** : SoundCloud n'utilise pas OAuth dans le MVP (import par URL), cette table sera utilisée uniquement pour Spotify et YouTube. SoundCloud pourra être ajouté plus tard si l'accès API officielle est obtenu.

```sql
CREATE TABLE oauth_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    platform TEXT NOT NULL, -- 'spotify', 'youtube' (et 'soundcloud' si OAuth futur)
    access_token TEXT NOT NULL, -- Chiffré
    refresh_token TEXT, -- Chiffré
    expires_at DATETIME,
    scope TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, platform)
);
```

### 3. playlists
Stocke toutes les playlists (natives et meta)

```sql
CREATE TABLE playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    platform TEXT NOT NULL, -- 'spotify', 'youtube', 'soundcloud', 'meta'
    external_id TEXT, -- ID sur la plateforme d'origine (NULL pour meta)
    name TEXT NOT NULL,
    description TEXT,
    image_url TEXT,
    is_meta BOOLEAN DEFAULT 0, -- 1 si c'est une meta-playlist
    track_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_synced_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, platform, external_id)
);

CREATE INDEX idx_playlists_user_platform ON playlists(user_id, platform);
CREATE INDEX idx_playlists_is_meta ON playlists(is_meta);
```

### 4. tracks
Stocke tous les morceaux uniques

**Valeurs possibles pour `platform`** : 'spotify', 'youtube', 'soundcloud'

**Note** : Le champ `album` peut être NULL pour YouTube et SoundCloud (pas toujours disponible). Le champ `isrc` est principalement disponible pour Spotify uniquement.

```sql
CREATE TABLE tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL, -- 'spotify', 'youtube', 'soundcloud'
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT,
    duration_ms INTEGER,
    image_url TEXT,
    external_url TEXT,
    isrc TEXT, -- International Standard Recording Code (pour matching cross-platform, Spotify uniquement)
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(platform, external_id)
);

CREATE INDEX idx_tracks_platform_external ON tracks(platform, external_id);
CREATE INDEX idx_tracks_isrc ON tracks(isrc);
```

### 5. playlist_tracks
Table de liaison many-to-many entre playlists et tracks

```sql
CREATE TABLE playlist_tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL,
    track_id INTEGER NOT NULL,
    position INTEGER, -- Ordre dans la playlist
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
    FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
    UNIQUE(playlist_id, track_id)
);

CREATE INDEX idx_playlist_tracks_playlist ON playlist_tracks(playlist_id);
CREATE INDEX idx_playlist_tracks_track ON playlist_tracks(track_id);
```

### 6. downloads (Phase 3)
Suivi des téléchargements

```sql
CREATE TABLE downloads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    track_id INTEGER NOT NULL,
    file_path TEXT,
    format TEXT, -- 'mp3', 'flac', etc.
    status TEXT, -- 'pending', 'downloading', 'completed', 'failed'
    error_message TEXT,
    downloaded_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

CREATE INDEX idx_downloads_user_status ON downloads(user_id, status);
```

### 7. sync_logs (Phase 4)
Logs de synchronisation automatique

```sql
CREATE TABLE sync_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    platform TEXT NOT NULL,
    sync_type TEXT, -- 'likes', 'playlists', 'full'
    status TEXT, -- 'success', 'failed', 'partial'
    new_tracks_count INTEGER DEFAULT 0,
    error_message TEXT,
    started_at DATETIME,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_sync_logs_user_platform ON sync_logs(user_id, platform);
```

### 8. liked_tracks (Phase 4)
Suivi des likes/favoris par plateforme

```sql
CREATE TABLE liked_tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    track_id INTEGER NOT NULL,
    platform TEXT NOT NULL,
    liked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
    UNIQUE(user_id, track_id, platform)
);

CREATE INDEX idx_liked_tracks_user_platform ON liked_tracks(user_id, platform);
```

### SoundCloud : `soundcloud_sources`

Seuls les liens donnés par l'utilisateur sont enregistrés. **Aucune playlist ni aucun morceau SoundCloud** n'est
écrit dans `playlists`, `tracks` ou `playlist_tracks` : le contenu reste en mémoire.

```sql
CREATE TABLE soundcloud_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,          -- 'profile' (un seul) ou 'playlist'
    url TEXT NOT NULL,
    external_id TEXT,            -- id SoundCloud, pour les liens de playlist
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, url),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

### Meta-playlists : `meta_playlist_tracks`

Une meta-playlist est une ligne de `playlists` (`platform = 'meta'`, `is_meta = 1`, `external_id` NULL ;
identifiant public = `playlists.id`). Ses morceaux ne passent pas par `playlist_tracks` : seule la référence
(plateforme + identifiant) est enregistrée, sans clé étrangère vers `tracks`, pour ne stocker aucun contenu
SoundCloud. La synchro Spotify conserve dans `tracks` les morceaux utilisés ici.

```sql
CREATE TABLE meta_playlist_tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL,
    platform TEXT NOT NULL,      -- 'spotify', 'soundcloud' ou 'local'
    external_id TEXT NOT NULL,   -- 'local' : SHA-256 du contenu du fichier
    position INTEGER NOT NULL,   -- à partir de 0
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    source_removed_at DATETIME,  -- Sprint 16 : sorti de toutes ses sources (gardé, marqué) ; NULL sinon
    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
    UNIQUE(playlist_id, platform, external_id)
);
```

### Sources d'un set : `meta_playlist_sources`, `meta_playlist_source_tracks` (Sprint 16)

Les playlists Spotify ou SoundCloud dont un set est fait, enregistrées à la création et par « Add a playlist »
(une source ajoutée de nouveau garde sa place). Pour chacune, un instantané des identifiants de ses morceaux à la
dernière comparaison (que des identifiants, SoundCloud compris). Deux colonnes de `playlists` s'y ajoutent :
`follow_sources` (le set suit ses sources ; 0 pour la colonne et les sets d'avant, mis à 1 à la création d'un set) et `sources_synced_at` (dernière mise à jour, ISO).

Mise à jour d'un set suivi, après chaque synchronisation (`backend/src/services/setFollowService.js`) :

- nouveaux = morceaux d'une source − morceaux de tous les instantanés du set : ajoutés à la fin, dans l'ordre
  des sources ; un morceau retiré du set à la main reste dans son instantané, il n'est donc jamais remis
- retirés = instantané − morceaux de la source : marqués (`source_removed_at`) s'ils ne sont dans aucune autre
  source ; démarqués s'ils y reviennent
- une source illisible (playlist Spotify non lisible ou disparue, SoundCloud pas encore lu) est ignorée : son
  instantané ne change pas, et ses morceaux comptent comme toujours présents

Les sets créés avant le Sprint 16 n'ont pas de source : refaire « Add a playlist » les enregistre.

```sql
CREATE TABLE meta_playlist_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL,  -- le set
    platform TEXT NOT NULL,        -- 'spotify' ou 'soundcloud'
    external_id TEXT NOT NULL,     -- identifiant de la playlist sur la plateforme
    position INTEGER NOT NULL,     -- ordre d'ajout
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    synced_at DATETIME,            -- dernière comparaison (ISO)
    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
    UNIQUE(playlist_id, platform, external_id)
);

CREATE TABLE meta_playlist_source_tracks (
    source_id INTEGER NOT NULL,    -- meta_playlist_sources.id ; la plateforme est celle de la source
    external_id TEXT NOT NULL,
    PRIMARY KEY (source_id, external_id),
    FOREIGN KEY (source_id) REFERENCES meta_playlist_sources(id) ON DELETE CASCADE
);
```

### Fichiers du dossier de téléchargement : `local_files`

Un fichier audio du dossier de téléchargement mis dans un set est identifié par le SHA-256 de son contenu
(`meta_playlist_tracks.platform = 'local'`) : il est retrouvé après avoir été renommé. Le dernier nom vu est
gardé ici : si le contenu a changé (tags modifiés dans un autre logiciel), le fichier de ce nom est pris ; un
fichier introuvable reste dans le set, affiché avec ce nom. Un fichier renommé *et* modifié est perdu.
Les empreintes sont calculées à l'ajout, puis gardées en mémoire tant que taille et date du fichier ne changent
pas. Le dossier est commun à tous les comptes, cette table aussi.

Un téléchargement est nommé d'après le seul titre de la vidéo (`<titre>.m4a`, `<titre> (2).m4a` pour une autre
vidéo du même titre) : son identifiant YouTube est noté ici à l'enregistrement, pour le lien vers la vidéo.
Les fichiers plus anciens, `<titre> [<id>].m4a`, se renomment avec `node backend/scripts/rename-downloads.js`.

```sql
CREATE TABLE local_files (
    hash TEXT PRIMARY KEY,       -- SHA-256 du contenu
    name TEXT NOT NULL,          -- dernier nom connu dans le dossier
    video_id TEXT,               -- vidéo YouTube d'origine (fichier téléchargé ici), sinon NULL
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Morceaux téléchargés depuis YouTube : `track_files`

Le fichier audio d'un morceau Spotify ou SoundCloud, trouvé et téléchargé sur YouTube depuis un set (Sprint 15).
Le morceau reste dans le set ; ce lien dit quel fichier du dossier est le sien (un seul par morceau, commun à
tous les comptes comme le dossier). Que des identifiants, SoundCloud compris.

```sql
CREATE TABLE track_files (
    platform TEXT NOT NULL,      -- 'spotify' ou 'soundcloud'
    external_id TEXT NOT NULL,
    hash TEXT NOT NULL,          -- local_files.hash
    video_id TEXT,               -- vidéo YouTube téléchargée
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (platform, external_id)
);
```

### Morceaux introuvables sur YouTube : `track_not_found`

Les morceaux cherchés sans succès : un « Refresh » ne les recherche plus, « Download from YouTube » si. La ligne
est effacée dès qu'une vidéo est trouvée. Du morceau, que l'identifiant (SoundCloud compris).

```sql
CREATE TABLE track_not_found (
    platform TEXT NOT NULL,      -- 'spotify' ou 'soundcloud'
    external_id TEXT NOT NULL,
    reason TEXT NOT NULL,        -- pourquoi aucune vidéo ne convient
    closest TEXT,                -- résultat YouTube le plus proche (JSON), à vérifier à la main
    searched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (platform, external_id)
);
```

---

## Vues utiles

### vue_all_playlists
Vue consolidée de toutes les playlists avec comptage de tracks

```sql
CREATE VIEW vue_all_playlists AS
SELECT
    p.id,
    p.user_id,
    p.platform,
    p.name,
    p.description,
    p.image_url,
    p.is_meta,
    COUNT(pt.track_id) as track_count,
    p.last_synced_at
FROM playlists p
LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
GROUP BY p.id;
```

## Stratégie de cache

- Les données des playlists sont mises en cache pour 15 minutes
- Synchronisation complète déclenchée manuellement ou toutes les 24h
- Synchronisation incrémentale (nouveaux likes) toutes les heures (Phase 4)
