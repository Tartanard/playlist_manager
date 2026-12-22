# Déploiement en local

L'application tourne sur cette machine et n'est accessible que d'elle (http://127.0.0.1:3001).
Sans Docker : configuration dans `backend/.env` et `frontend/.env.local` (voir le README), la même que pour
le développement. Avec Docker : un seul fichier, `.env` à la racine (voir plus bas).

## Sans Docker

```bash
./quick_start.sh prod      # construit le frontend, lance les deux serveurs et la sauvegarde quotidienne
```

Ctrl+C arrête tout. Journaux dans `logs/` (une ligne JSON par événement côté backend). Rien ne redémarre
tout seul après un arrêt ou un redémarrage de la machine.

## Téléchargement audio (yt-dlp)

Il faut `ffmpeg` et le binaire officiel de yt-dlp (le paquet Python demande Python 3.11 au moins) :

```bash
curl -fL -o ~/.local/bin/yt-dlp_linux https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux
chmod +x ~/.local/bin/yt-dlp_linux
```

Dans `backend/.env` : `DOWNLOAD_DIR` (dossier de destination ; vide = fonction désactivée) et `YTDLP_PATH`.
Si les téléchargements se mettent à échouer, mettre à jour : `~/.local/bin/yt-dlp_linux -U`.
Avec Docker, yt-dlp et ffmpeg sont dans l'image (voir plus bas).

### YouTube Premium (facultatif)

Avec un compte Premium, YouTube fournit de l'audio à 256 kb/s, quand il existe, au lieu d'environ 130. Sans ce
réglage, ou si la session a expiré, les téléchargements continuent en qualité normale.

> yt-dlp avertit qu'un compte utilisé ainsi peut être bloqué, temporairement ou non : éviter les gros volumes.
> Le fichier de cookies donne accès au compte : ne pas le partager, ni le mettre dans le dossier de musique.
> Il sert à tous les utilisateurs de l'app.

1. Ouvrir une fenêtre de navigation privée, se connecter à YouTube avec le compte Premium
2. Dans le même onglet, aller sur `https://www.youtube.com/robots.txt`
3. Exporter les cookies de `youtube.com` au format Netscape (`cookies.txt`) avec une extension conseillée par la
   [FAQ de yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/FAQ#how-do-i-pass-cookies-to-yt-dlp), puis fermer la
   fenêtre privée sans se déconnecter (sinon YouTube renouvelle les cookies, et le fichier ne marche plus)
4. Ranger le fichier et le protéger (yt-dlp doit pouvoir le réécrire) :
   ```bash
   mkdir -p ~/.config/playlist-finder
   mv CHEMIN/cookies.txt ~/.config/playlist-finder/youtube-cookies.txt
   chmod 600 ~/.config/playlist-finder/youtube-cookies.txt
   ```
5. Dans `backend/.env` : `YTDLP_COOKIES_FILE=/home/MOI/.config/playlist-finder/youtube-cookies.txt`, puis relancer

Avec Docker, copier plutôt le fichier dans le volume, mettre `YTDLP_COOKIES_FILE=/data/youtube-cookies.txt` dans
`.env`, puis `docker compose up -d` :

```bash
docker compose exec -T backend sh -c 'umask 077; cat > /data/youtube-cookies.txt; chown --reference=/data /data/youtube-cookies.txt' < cookies.txt
```

La page « Downloads » dit si le fichier est utilisable, et chaque téléchargement affiche l'audio reçu
(« AAC 256 kb/s »). Si elle demande de l'exporter à nouveau, recommencer à l'étape 1.

## Avec Docker Compose (installation pour n'importe qui)

> Essayé le 2026-12-21 sous Linux (WSL2) : construction, démarrage, téléchargement, sauvegarde, reprise d'une base.
> Reste à essayer avant de diffuser l'installation : la connexion avec un vrai compte Spotify.

C'est la façon d'installer l'app sur une autre machine (Linux, Windows ou macOS avec Docker Desktop,
Raspberry Pi 64 bits). Rien d'autre à installer : Node, yt-dlp, ffmpeg et ffprobe sont dans les images.
Seul fichier à écrire : `.env` à la racine, avec les clés Spotify. Les secrets (clé de chiffrement de la base,
secrets partagés entre les deux serveurs) sont créés au premier démarrage et gardés dans le volume `data`.

### Installer

1. Installer Docker : Docker Desktop sous Windows et macOS ; sous Ubuntu, `sudo apt install docker.io docker-compose-v2`
   puis `sudo usermod -aG docker "$USER"` et rouvrir la session (ce groupe donne des droits équivalents à root).
   Ne pas installer en plus la version snap de Docker : les deux se disputent `/run/docker.sock`, et chacune a ses
   propres volumes. Avec la version snap, ne pas installer l'app dans `/tmp` : les fichiers y seraient invisibles.
2. Créer une app sur https://developer.spotify.com/dashboard, avec l'adresse de retour (Redirect URI)
   `http://127.0.0.1:3001/api/auth/spotify/callback`. En mode développement, Spotify demande d'ajouter à l'app
   les comptes qui pourront se connecter (onglet « User Management »).
3. Récupérer le code, puis configurer et lancer :

```bash
git clone <adresse du dépôt> playlist_finder && cd playlist_finder
cp .env.example .env              # y écrire SPOTIFY_CLIENT_ID et SPOTIFY_CLIENT_SECRET
docker compose up -d --build      # la première construction prend plusieurs minutes
```

4. Ouvrir http://127.0.0.1:3001 (pas `localhost` : Spotify le refuse).

Les fichiers audio arrivent dans `downloads/` à côté de `docker-compose.yml`, ou dans le dossier indiqué par
`DOWNLOAD_DIR` dans `.env`. Sous Linux, les fichiers écrits appartiennent au propriétaire de ce dossier
(ou à `PUID`/`PGID` si on les donne). L'app n'est accessible que depuis la machine elle-même.

### Au quotidien

```bash
docker compose ps                 # backend doit être "healthy"
docker compose logs -f
docker compose down               # arrêter (la base et les secrets restent dans le volume "data")
docker compose up -d              # relancer ; les conteneurs redémarrent aussi avec la machine
```

Mettre à jour l'app : `git pull` puis `docker compose up -d --build`. Mettre à jour yt-dlp, si les
téléchargements se mettent à échouer : `docker compose build --no-cache backend && docker compose up -d`.

Ne pas lancer en même temps que `quick_start.sh` : même port 3001. Ne jamais faire `docker compose down -v` :
`-v` efface le volume `data`, donc la base et la clé de chiffrement.

### Garder la clé de chiffrement

Sans elle, les jetons Spotify d'une sauvegarde sont illisibles. La noter ailleurs :

```bash
docker compose exec backend cat /data/secrets.env
```

Pour réinstaller avec une ancienne base, recopier sa valeur dans `.env` (`ENCRYPTION_KEY=...`) : une valeur
donnée dans `.env` remplace celle du volume.

### Reprendre la base existante

Le conteneur a sa propre base, vide au départ. Pour y copier celle de l'installation sans Docker, application
arrêtée, avec dans `.env` la même `ENCRYPTION_KEY` que dans `backend/.env` :

```bash
./quick_start.sh backup
docker compose down
docker compose run --rm --no-deps -v "$PWD/backups:/backups:ro" backend \
  sh -c 'rm -f /data/playlist_finder.db* && cp /backups/NOM_DE_LA_COPIE.db /data/playlist_finder.db'
docker compose up -d
```

## Configuration de production

`quick_start.sh prod` et Docker Compose fixent eux-mêmes `NODE_ENV=production`, `HOST` et `BACKEND_URL`.

| Variable (backend) | Rôle | Défaut |
|---|---|---|
| `LOG_LEVEL` | `error`, `warn`, `info`, `debug` (requêtes SQL) | `info` |
| `RATE_LIMIT_API` | requêtes par minute et par utilisateur | 300 |
| `RATE_LIMIT_SOUNDCLOUD_ADD` | ajouts de liens SoundCloud par minute et par utilisateur | 10 |
| `RATE_LIMIT_LOGIN` | appels de connexion Spotify par minute, au total | 30 |
| `BACKUP_DIR`, `BACKUP_KEEP` | dossier et nombre de copies gardées | `backups/`, 14 |

## Sauvegarde et restauration

- Automatique : au démarrage puis toutes les 24 h (mode `prod` et Docker). À la main : `./quick_start.sh backup`
- Les jetons y restent chiffrés : **garder `ENCRYPTION_KEY` à part**, sans elle ils sont illisibles
- Les copies sont sur le même disque : en copier une ailleurs pour se protéger d'une panne
- Restaurer (sans Docker), application arrêtée :

```bash
rm -f backend/playlist_finder.db-wal backend/playlist_finder.db-shm
cp backups/NOM_DE_LA_COPIE.db backend/playlist_finder.db
```

## Vérifications

```bash
curl http://127.0.0.1:4000/health   # sans Docker ; 503 si la base est illisible
./quick_start.sh test               # tests backend, types, lint
./quick_start.sh e2e                # parcours dans un navigateur, base jetable, sans Spotify ni SoundCloud
```

## Pour une future mise en ligne (non fait)

HTTPS (les cookies sécurisés s'activent avec un `NEXTAUTH_URL` en `https://`), nouvelle adresse de retour dans
le tableau de bord Spotify, hébergeur, sauvegarde hors machine, monitoring.
