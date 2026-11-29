# Sprint 12 : téléchargement audio (yt-dlp)

Télécharger en m4a ou mp3 des vidéos YouTube dont le lien est collé (mes vidéos ou contenus libres).
Pas d'API YouTube ni de connexion Google. Les sprints DJ suivants sont renumérotés 13 à 15.

- [x] Binaire officiel `yt-dlp_linux` 2026.11.23 installé (`~/.local/bin`), options essayées en réel
- [x] Backend : validation des liens, file d'attente, annulation, aucun fichier écrasé
- [x] Page « Downloads » (BFF, progression, erreurs)
- [x] Tests (`./quick_start.sh test` et `e2e`)
- [ ] Revue de code et de sécurité
- [ ] Essai réel avec une de mes vidéos

Dossier de destination : `DOWNLOAD_DIR` dans `backend/.env` (dossier Musique de Windows).

## Reprise sur un autre PC

Branche `sprint11-style-structure` (sprints 11 et 12, pas encore fusionnée dans `main`).

1. Copier à la main, hors git : `backend/.env`, `frontend/.env.local` et la base (`./quick_start.sh backup` ;
   la même `ENCRYPTION_KEY` est nécessaire pour la relire)
2. Installer `ffmpeg` et `yt-dlp_linux` (voir `docs/12-deploiement.md`)
3. Dans `backend/.env`, adapter `DOWNLOAD_DIR` et `YTDLP_PATH` : les chemins sont propres à chaque machine
4. `./quick_start.sh test` puis `./quick_start.sh e2e`

## Reste à faire

- Revue de code et de sécurité (non faite)
- Essai réel depuis la page, dont l'écriture dans un dossier Windows (`/mnt/c`) et une vraie playlist
  (jamais essayées ; seuls une vidéo libre en m4a/mp3 et une annulation l'ont été, hors page)
- Essai réel du sprint 11 avec le vrai compte
