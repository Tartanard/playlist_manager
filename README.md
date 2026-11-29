# Playlist Finder

Application web pour réunir ses playlists Spotify et SoundCloud, en composer des sets, et télécharger en m4a ou
mp3 ses propres vidéos YouTube (ou des contenus libres) à partir d'un lien. L'API YouTube est mise de côté.

## Démarrage

Prérequis : Node.js 20+, npm, curl. Pour les téléchargements : Node.js 22+, ffmpeg et yt-dlp
(voir [Déploiement en local](./docs/12-deploiement.md)).

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# remplir les deux fichiers (voir les commentaires qu'ils contiennent)

./quick_start.sh         # installe les dépendances si besoin, lance les deux serveurs
./quick_start.sh prod    # mode production, en local, avec sauvegarde quotidienne de la base
./quick_start.sh test    # tests backend, vérification TypeScript, lint
./quick_start.sh e2e     # parcours dans un navigateur (sans Spotify ni SoundCloud)
```

L'application est sur http://127.0.0.1:3001 (Spotify refuse `localhost`).

Valeurs obligatoires :

- `backend/.env` : `ENCRYPTION_KEY`, `INTERNAL_API_SECRET`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`,
  `SPOTIFY_REDIRECT_URI`
- `frontend/.env.local` : `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `INTERNAL_API_SECRET` (identique au backend)

Facultatif, dans `backend/.env` : `DOWNLOAD_DIR` (sans lui, les téléchargements sont désactivés) et `YTDLP_PATH`.

L'application Spotify se crée sur https://developer.spotify.com/dashboard.

## Structure

```
backend/          API Express + SQLite
frontend/         Next.js (App Router, TypeScript, Tailwind), routes BFF dans app/api
docs/             Spécifications, archive et suivi du projet
quick_start.sh    Lancement et vérifications
CLAUDE.md         Consignes pour Claude Code
```

## Documentation

- [Guide utilisateur](./docs/11-guide-utilisateur.md)
- [Déploiement en local](./docs/12-deploiement.md)
- [Index des spécifications](./docs/README.md)
- [État d'avancement](./docs/suivi/STATUS.md)

## Dépannage

- Port occupé : `ss -ltnp | grep -E ':(3001|4000)'`
- Un serveur ne démarre pas : voir `logs/backend.log` et `logs/frontend.log`

## Licence

ISC
