# Playlist Finder

Application web pour réunir ses playlists Spotify et SoundCloud, en composer des sets qui suivent leurs playlists
sources, et télécharger en m4a ou mp3 ses propres vidéos YouTube (ou des contenus libres) à partir d'un lien.

## Installer avec Docker

Seul Docker est à installer : Node, yt-dlp, ffmpeg et ffprobe sont dans les images. Fonctionne sous Linux,
sous Windows et macOS avec Docker Desktop, et sur un Raspberry Pi 64 bits.

1. Créer une application sur https://developer.spotify.com/dashboard, avec comme adresse de retour (Redirect URI)
   `http://127.0.0.1:3001/api/auth/spotify/callback`. En mode développement, ajouter dans « User Management »
   les comptes Spotify qui pourront se connecter.
2. Configurer et lancer :

   ```bash
   git clone <adresse du dépôt> playlist_finder && cd playlist_finder
   cp .env.example .env              # y écrire SPOTIFY_CLIENT_ID et SPOTIFY_CLIENT_SECRET
   docker compose up -d --build      # la première construction prend plusieurs minutes
   ```

3. Ouvrir http://127.0.0.1:3001 (pas `localhost`, que Spotify refuse).

Les secrets sont créés au premier démarrage. Les fichiers audio arrivent dans `downloads/`, ou dans le dossier
choisi avec `DOWNLOAD_DIR` dans `.env`. Mise à jour, sauvegarde de la clé de chiffrement et reprise d'une base
existante : voir [Déploiement en local](./docs/12-deploiement.md#avec-docker-compose-installation-pour-nimporte-qui).

## Développement

Prérequis : Node.js 22+, npm, curl ; pour les téléchargements, ffmpeg et yt-dlp
(voir [Déploiement en local](./docs/12-deploiement.md#téléchargement-audio-yt-dlp)).

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# remplir les deux fichiers (voir les commentaires qu'ils contiennent)

./quick_start.sh         # installe les dépendances si besoin, lance les deux serveurs
./quick_start.sh prod    # mode production, en local, avec sauvegarde quotidienne de la base
./quick_start.sh test    # tests backend, vérification TypeScript, lint
./quick_start.sh e2e     # parcours dans un navigateur (sans Spotify ni SoundCloud)
```

L'application est sur http://127.0.0.1:3001.

Valeurs obligatoires :

- `backend/.env` : `ENCRYPTION_KEY`, `INTERNAL_API_SECRET`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`,
  `SPOTIFY_REDIRECT_URI`
- `frontend/.env.local` : `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `INTERNAL_API_SECRET` (identique au backend)

Facultatif, dans `backend/.env` : `DOWNLOAD_DIR` (sans lui, les téléchargements sont désactivés), `YTDLP_PATH`
et `SYNC_EVERY_MINUTES` (relecture automatique des playlists).

## Structure

```
backend/             API Express + SQLite ; backend/docker/ : démarrage du conteneur et création des secrets
frontend/            Next.js (App Router, TypeScript, Tailwind), routes BFF dans app/api
docs/                Spécifications, archive et suivi du projet
docker-compose.yml   Installation avec Docker (configuration dans .env, voir .env.example)
quick_start.sh       Lancement et vérifications
CLAUDE.md            Consignes pour Claude Code
```

## Documentation

- [Guide utilisateur](./docs/11-guide-utilisateur.md)
- [Déploiement en local](./docs/12-deploiement.md)
- [Index des spécifications](./docs/README.md)
- [État d'avancement](./docs/suivi/STATUS.md)

## Dépannage

- Port occupé : `ss -ltnp | grep -E ':(3001|4000)'`
- Un serveur ne démarre pas : `logs/backend.log` et `logs/frontend.log`, ou avec Docker `docker compose logs`
- Spotify refuse la connexion : vérifier l'adresse de retour et que le compte est dans « User Management »

## Licence

ISC
