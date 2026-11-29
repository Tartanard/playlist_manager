# Déploiement en local

L'application tourne sur cette machine et n'est accessible que d'elle (http://127.0.0.1:3001).
Configuration dans `backend/.env` et `frontend/.env.local` (voir le README), la même que pour le développement.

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
La fonction n'est pas disponible avec Docker.

## Avec Docker Compose

> Les fichiers Docker n'ont pas encore été essayés avec Docker (voir le suivi du Sprint 10).

Prérequis (une fois, Ubuntu) :

```bash
sudo apt install docker-compose-v2
sudo usermod -aG docker "$USER"   # puis rouvrir la session ; ce groupe donne des droits équivalents à root
```

Dans les deux fichiers de configuration, écrire les valeurs sans commentaire en fin de ligne.

```bash
docker compose up -d --build      # construire et lancer
docker compose ps                 # backend doit être "healthy"
docker compose logs -f
docker compose down               # arrêter (la base reste dans le volume "data")
```

Ne pas lancer en même temps que `quick_start.sh` : même port 3001.

### Reprendre la base existante

Le conteneur a sa propre base, vide au départ. Pour y copier celle de la machine (avec la même
`ENCRYPTION_KEY`), application arrêtée :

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
