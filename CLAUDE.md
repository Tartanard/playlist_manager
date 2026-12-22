# Playlist Finder

Backend Express + SQLite (`backend/`, port 4000), frontend Next.js (`frontend/`, port 3001). Docs et suivi en français.

## Commandes

```bash
./quick_start.sh         # lance backend + frontend
./quick_start.sh test    # tests backend, tsc, eslint
./quick_start.sh e2e     # Playwright (ports 3101/4100, base jetable)
./quick_start.sh prod    # production en local
```

## Où est quoi

- `docs/` : spécifications (index dans `docs/README.md`) ; `docs/archive/` : périmé, ne pas suivre
- `docs/suivi/STATUS.md` : état d'avancement
- `docs/suivi/TODO/`, `docs/suivi/DONE/`, `docs/suivi/backlog.md` : tâches
- `frontend/AGENTS.md` : règles Next.js, géré par `next dev`
- `desktop/` : application Windows (Electron), voir `docs/15-application-windows.md` ; tests : `cd desktop && npm test`

## Suivi des sprints

- Un fichier par sprint : `docs/suivi/TODO/YYYY-MM-DD_HH-MM-SS_<sprint>.md`
- Cocher au fur et à mesure (aussi dans `docs/07-roadmap.md`)
- Sprint terminé (essai réel compris) : `git mv` vers `docs/suivi/DONE/`, mettre à jour `STATUS.md`
- Les points mineurs reportés vont dans `docs/suivi/backlog.md`

## Contraintes

- Ouvrir l'app sur `http://127.0.0.1:3001` : Spotify refuse `localhost`, et le port 3000 est pris sur la machine
- SoundCloud : aucun contenu en base, seulement les liens et identifiants
- API YouTube mise de côté (pas d'OAuth Google) ; seul le téléchargement par lien collé (yt-dlp) existe

Tu dois reprendre avec cette session 
claude --resume b0d83170-22c1-4d45-b20f-c45ee631694d
