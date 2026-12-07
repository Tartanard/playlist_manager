# Migration vers un Raspberry Pi

> Étude du 2026-12-07, rien n'est encore fait. Objectif : l'application tourne jour et nuit sur un Raspberry Pi
> allumé en permanence, et se synchronise toute seule avec les playlists toutes les heures.

## En bref

| Question | Réponse |
|---|---|
| L'application peut-elle tourner sur un Pi ? | Oui, sans changer le code (Pi 4 ou 5, 4 Go ou plus) |
| Peut-on s'y connecter à Spotify depuis un autre appareil ? | Oui, à condition d'avoir une adresse HTTPS (Tailscale, voir plus bas) |
| Redémarre-t-elle seule après une coupure ? | Pas aujourd'hui : il faut des services systemd (fournis plus bas) |
| Synchronisation toutes les heures ? | Possible, mais **à développer** : aujourd'hui elle ne se fait qu'au clic sur « Refresh » |
| Les sets suivent-ils leurs playlists d'origine ? | Non : un set est une copie faite au moment de l'ajout (Sprint 8 bis). Les faire suivre est une nouvelle fonction |

## 1. Matériel

- **Raspberry Pi 5 (4 ou 8 Go)** de préférence ; un Pi 4 de 4 Go convient, avec une construction du frontend plus lente
- **SSD en USB** pour le système, ou au moins pour la base et `DOWNLOAD_DIR` : une carte SD s'use vite avec les
  écritures SQLite et les téléchargements audio
- Alimentation officielle (une alimentation trop faible provoque des plantages aléatoires), boîtier ventilé
- Câble Ethernet plutôt que Wi-Fi si possible
- Consommation : quelques watts, soit quelques euros d'électricité par an

## 2. Installation sur le Pi

**Raspberry Pi OS 64 bits (Lite suffit)**. Le binaire de yt-dlp et `better-sqlite3` demandent de l'ARM 64 bits.

```bash
# Node.js LTS (dépôt NodeSource) ; même version majeure que sur le PC
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt install -y nodejs git ffmpeg build-essential python3

# yt-dlp : binaire ARM 64 bits (et non yt-dlp_linux, qui est pour x86)
mkdir -p ~/.local/bin
curl -fL -o ~/.local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64
chmod +x ~/.local/bin/yt-dlp

# Code
git clone <dépôt> ~/playlist_finder
cd ~/playlist_finder
(cd backend && npm ci)          # recompile better-sqlite3 pour le Pi : ne jamais copier node_modules depuis le PC
(cd frontend && npm ci && npm run build)   # quelques minutes sur un Pi
```

`build-essential` et `python3` ne servent que si `better-sqlite3` n'a pas de binaire précompilé pour la version de Node.

## 3. Reprendre les données du PC

Sur le PC, application arrêtée :

```bash
./quick_start.sh backup                  # copie cohérente de la base dans backups/
scp backups/NOM_DE_LA_COPIE.db pi:~/playlist_finder/backend/playlist_finder.db
scp backend/.env pi:~/playlist_finder/backend/.env
scp frontend/.env.local pi:~/playlist_finder/frontend/.env.local
rsync -a DOSSIER_DES_TELECHARGEMENTS/ pi:~/musique/   # contenu de DOWNLOAD_DIR
```

- **Même `ENCRYPTION_KEY`** obligatoire : sinon les jetons Spotify en base sont illisibles (il faudra se reconnecter)
- Les fichiers audio sont reconnus par leur empreinte (SHA-256) et leur nom, pas par leur chemin : on peut changer
  de dossier, il suffit de mettre à jour `DOWNLOAD_DIR` et `YTDLP_PATH=/home/pi/.local/bin/yt-dlp` dans `backend/.env`
- SoundCloud : rien à migrer de plus, seuls les liens sont en base

Une fois le Pi validé, **ne plus lancer l'application sur le PC avec la même base** : deux copies divergeraient.

## 4. Accès depuis un autre appareil, et Spotify

Aujourd'hui tout écoute sur `127.0.0.1` et Spotify n'accepte comme adresse de retour que `http://127.0.0.1` ou
une adresse en `https://`. Ouvrir `http://192.168.x.x:3001` depuis le PC ferait donc échouer la connexion Spotify.

### Solution retenue : Tailscale (réseau privé, HTTPS fourni)

1. Installer Tailscale sur le Pi et sur les appareils qui s'en servent (PC, téléphone), même compte
2. Dans la console Tailscale : activer MagicDNS et les certificats HTTPS
3. Sur le Pi : `sudo tailscale serve --bg 3001` (syntaxe des versions récentes, voir `tailscale serve --help`).
   L'application devient accessible sur `https://<nom-du-pi>.<tailnet>.ts.net`, **uniquement depuis vos appareils**
4. Remplacer `http://127.0.0.1:3001` par cette adresse dans :
   - `backend/.env` : `FRONTEND_URL`, `CORS_ORIGIN`, `SPOTIFY_REDIRECT_URI` (`…/api/auth/spotify/callback`)
   - `frontend/.env.local` : `NEXTAUTH_URL` (les cookies sécurisés s'activent tout seuls en `https://`)
5. Ajouter la nouvelle adresse de retour dans le tableau de bord Spotify (garder l'ancienne pour le PC si besoin)

Les deux serveurs restent sur `127.0.0.1` : seul Tailscale les expose, en HTTPS.

**À ne pas faire** : ouvrir un port sur la box. L'application n'a pas de mot de passe à elle, la connexion Spotify
sert d'identification, et le téléchargement audio ne doit pas être accessible à tous.

Solution de dépannage sans Tailscale : un tunnel SSH depuis le PC (`ssh -L 3001:127.0.0.1:3001 pi`), puis
`http://127.0.0.1:3001` comme aujourd'hui, sans rien changer à la configuration. Ça ne marche que tant que le
tunnel est ouvert, et pas depuis un téléphone.

## 5. Fonctionnement permanent (systemd)

`quick_start.sh prod` est fait pour un terminal ouvert : Ctrl+C arrête tout et rien ne redémarre seul. Sur le Pi,
trois services remplacent ce script (adapter `User` et les chemins).

`/etc/systemd/system/playlist-backend.service` :

```ini
[Unit]
Description=Playlist Finder backend
After=network-online.target
Wants=network-online.target

[Service]
User=pi
WorkingDirectory=/home/pi/playlist_finder/backend
Environment=NODE_ENV=production HOST=127.0.0.1 PORT=4000
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/playlist-frontend.service` :

```ini
[Unit]
Description=Playlist Finder frontend
After=playlist-backend.service
Requires=playlist-backend.service

[Service]
User=pi
WorkingDirectory=/home/pi/playlist_finder/frontend
Environment=NODE_ENV=production BACKEND_URL=http://127.0.0.1:4000
ExecStart=/usr/bin/npx next start -p 3001 -H 127.0.0.1
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/playlist-backup.service` (même rôle que dans `quick_start.sh prod`) :

```ini
[Unit]
Description=Playlist Finder backup every 24 h

[Service]
User=pi
WorkingDirectory=/home/pi/playlist_finder/backend
ExecStart=/usr/bin/node scripts/backup.js --every 24
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now playlist-backend playlist-frontend playlist-backup
systemctl status playlist-backend
journalctl -u playlist-backend -f      # journaux
```

Entretien :

- yt-dlp casse régulièrement quand YouTube change : `~/.local/bin/yt-dlp -U` une fois par semaine (minuteur
  systemd ou `crontab -e` : `0 4 * * 1 /home/pi/.local/bin/yt-dlp -U`)
- Mise à jour de l'application : `git pull`, `npm ci` dans les deux dossiers, `npm run build` dans `frontend/`,
  puis `sudo systemctl restart playlist-backend playlist-frontend`
- Sauvegardes : `backups/` est sur le même disque ; en copier une régulièrement ailleurs (PC, clé, cloud)

## 6. Synchronisation toutes les heures

### Fait au Sprint 16 (niveaux 1 et 2)

- Minuteur dans le backend (`backend/src/services/syncScheduler.js`) : `SYNC_EVERY_MINUTES=60` dans
  `backend/.env` (vide = désactivé, 5 au minimum). Les comptes l'un après l'autre : Spotify, SoundCloud, puis les
  sets suivis. Le premier passage a lieu un intervalle après le démarrage (au démarrage, SoundCloud est relu de
  toute façon et les sets suivis mis à jour ensuite)
- Sets qui suivent leurs sources : interrupteur set par set, activé pour un nouveau set ; nouveaux morceaux ajoutés à
  la fin ; morceau retiré d'une source gardé et marqué ; morceau retiré à la main jamais remis
  (`docs/03-database-schema.md`, « Sources d'un set »)
- Jeton Spotify révoqué : synchronisation arrêtée pour ce compte jusqu'à la reconnexion, signalé sur « Sources » ;
  erreur SoundCloud : réessai une heure plus tard. Bilan du dernier passage sur « Sources » (en mémoire)
- Reste le niveau 3 (téléchargement automatique), plus bas

### Ce qui existait avant le Sprint 16

- **Spotify** : `syncUserPlaylists` (`backend/src/services/spotifySyncService.js`) relit la liste des playlists, et
  ne recharge les morceaux que des playlists dont le `snapshot_id` a changé. Une synchronisation sans changement
  coûte donc un ou deux appels à Spotify. Le jeton se rafraîchit seul (`refreshStoredToken`) : **aucun navigateur
  n'est nécessaire**, ce qui rend l'automatisation possible
- **SoundCloud** : `soundcloudLibrary.reload` relit profil, likes et playlists ; le contenu reste en mémoire (rien
  en base, par contrainte du projet)
- Ces deux synchronisations ne partent **que** d'un clic sur « Refresh » dans l'interface
- **Les sets sont des copies** : une playlist Spotify mise à jour ne change pas le set fait à partir d'elle
- **Sprint 15 (en cours)** : retrouver sur YouTube les morceaux d'un set et les télécharger, au clic

### Faisabilité : oui

Toutes les heures, c'est très peu pour Spotify (grâce au `snapshot_id`) et raisonnable pour SoundCloud. Le Pi est
chez vous, avec une adresse IP résidentielle : YouTube bloque beaucoup moins qu'avec un serveur dans un centre
de données.

### Ce qu'il faut développer (Sprint 16, niveaux 1 et 2 ; le niveau 3 viendra plus tard)

Trois niveaux, chacun utile seul :

1. **Rafraîchissement automatique des playlists** : un minuteur **dans le backend** (`SYNC_EVERY_MINUTES=60`,
   désactivé si vide), qui appelle pour chaque utilisateur connecté à Spotify `syncUserPlaylists`, puis
   `soundcloudLibrary.reload`.
   Il doit tourner dans le processus du backend et non dans un script séparé : le cache SoundCloud est en
   mémoire du backend, et `syncInFlight` évite qu'un clic sur « Refresh » et le minuteur synchronisent en même
   temps.
2. **Sets qui suivent leurs playlists** : garder le lien set → playlists sources (nouvelle table), et à chaque
   synchronisation ajouter au set les nouveaux morceaux de ses sources. À décider : suivi activé set par set ou
   pour tous ? Un morceau retiré de la playlist est-il retiré du set, ou gardé (un set préparé à la main ne doit
   pas perdre de morceaux sans prévenir) ?
3. **Téléchargement automatique des nouveaux morceaux** : après la synchronisation, envoyer les morceaux sans
   fichier des sets suivis à la recherche YouTube du Sprint 15. À prévoir : un nombre maximal de téléchargements
   par heure, l'espace disque restant, et le rappel légal du guide utilisateur (téléchargement permis seulement
   pour ses propres contenus, sous licence libre, ou dans le cadre de la loi).

Dans l'interface : la date de la dernière synchronisation automatique et son bilan (playlists changées, morceaux
ajoutés, téléchargés, échecs), et les erreurs dans les journaux.

### Points d'attention

- **Jeton Spotify révoqué** (mot de passe changé, accès retiré) : la synchronisation échoue jusqu'à la prochaine
  connexion ; l'afficher dans l'interface plutôt que réessayer toutes les heures
- **SoundCloud** passe par un accès non officiel : en cas d'erreur, attendre l'heure suivante sans insister
- **Plusieurs utilisateurs** : les synchroniser l'un après l'autre, pas en parallèle (limites de Spotify)
- **Pi éteint ou redémarré** : rien n'est perdu, la synchronisation reprend au démarrage du backend

## 7. Liste de migration

- [ ] Pi, SSD, Raspberry Pi OS 64 bits, Ethernet
- [ ] Node.js, ffmpeg, yt-dlp ARM 64 ; `npm ci` et `npm run build` sur le Pi
- [ ] Copie de la base (avec la même `ENCRYPTION_KEY`), des `.env` et des fichiers audio
- [ ] Tailscale + `tailscale serve`, nouvelles adresses dans les `.env` et dans le tableau de bord Spotify
- [ ] Services systemd activés ; vérifier qu'ils redémarrent après `sudo reboot`
- [ ] Essai réel : connexion Spotify depuis le PC et le téléphone, Refresh, téléchargement, lecture audio
- [ ] Mise à jour hebdomadaire de yt-dlp ; copie des sauvegardes hors du Pi
- [x] Sprint « synchronisation automatique » (section 6) planifié dans `docs/07-roadmap.md` (Sprint 16)
- [ ] Mettre à jour `docs/12-deploiement.md` une fois la migration faite
