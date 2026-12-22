# Application Windows (.exe)

Hors numérotation des sprints. Spécification : `docs/15-application-windows.md`.
Choix de la personne qui utilise l'app (2026-12-14) : utilisable par d'autres personnes (chacune ses clés Spotify,
saisies au premier démarrage), Electron avec installateur, construit sous Windows par la personne elle-même.

- [x] `desktop/` : fenêtre Electron, démarrage et arrêt du backend et du frontend, réglages au premier démarrage
- [x] Données dans le dossier de l'utilisateur, secrets générés au premier démarrage (plus de `.env`)
- [x] yt-dlp, ffmpeg et ffprobe embarqués ; arrêt d'un téléchargement par `taskkill` sous Windows (backend)
- [x] Script de préparation (`npm run stage`) et configuration `electron-builder` (installateur et portable)
- [x] Tests (`cd desktop && npm test`) et essai du paquet Linux (`PF_SMOKE=1`)
- [ ] Construire le .exe sous Windows (`npm run dist`) et noter les erreurs
- [ ] Essai réel sous Windows : premier démarrage, connexion Spotify, lecture d'un set, téléchargement et annulation d'un téléchargement, fermeture (plus aucun processus `yt-dlp`, `ffmpeg` ou `Playlist Finder` ensuite)
- [ ] Mise à jour de `docs/suivi/STATUS.md` une fois l'essai fait, puis `git mv` vers `DONE/`

## Reporté (backlog si on y revient)

- Signature du code (certificat), mise à jour automatique de l'application et de yt-dlp
- Construction automatique (GitHub Actions sur un runner Windows)
