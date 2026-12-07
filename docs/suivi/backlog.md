# Backlog (points mineurs, hors sprint)

## Reporté
- [x] Rate limiting sur `/api/auth` et sur l'ajout de liens SoundCloud (Sprint 9)
- [ ] Surveiller : `[BFF] Spotify callback rejected: 502 {}` (vu une fois au Sprint 2)

## Revue de code du Sprint 4 (rien de bloquant)
- [ ] Refresh de la page détail : enregistre l'ancien `snapshot_id`, la sync suivante re-télécharge la playlist une fois (antérieur au Sprint 4)
- [ ] Type du callback BFF : `email` peut être `null` (typé `string`)
- [ ] Cartes du dashboard : l'infobulle « Tracks not accessible » ne s'affiche plus (carte entièrement cliquable)
- [ ] Règles d'accents dupliquées : `backend/src/utils/text.js` et `frontend/lib/text.ts` (à garder identiques)
- [x] Parcours E2E Playwright (Sprint 9)
- [ ] Pas de tests unitaires frontend

## Sprints 9 et 10
- [ ] Docker (Sprint 10, reporté le 2026-11-29) : installer Compose, construire et essayer les conteneurs avec le vrai compte
  (prérequis dans `docs/12-deploiement.md`)
- [ ] Mise en ligne : HTTPS, hébergeur, sauvegarde hors machine, monitoring
- [ ] Images Docker : le frontend et le backend ne redémarrent pas sur un healthcheck en échec

## Téléchargement (Sprint 12)
- [x] Revue de code et de sécurité (faite au Sprint 13)
- [ ] Docker : ajouter yt-dlp et ffmpeg, monter le dossier de destination
- [ ] Vidéos privées (cookies du navigateur)
- [ ] Historique des téléchargements conservé après redémarrage (liens et erreurs)
- [x] Fichiers du dossier affichés après un redémarrage (bug corrigé le 2026-11-29)
- [ ] Liste des fichiers relue à chaque poll (1 s) : à revoir si le dossier devient gros

## Revue de code du téléchargement (Sprint 13, points mineurs)
- [ ] Les dossiers `.incomplete/<id>` restent après un arrêt brutal ; `SIGUSR2` (nodemon) n'est pas géré
- [ ] Après annulation d'une playlist, un fichier terminé pourrait manquer jusqu'au rechargement (bien moins
  probable depuis qu'il n'y a plus de copie)
- [ ] La carte d'une playlist prend le titre de la dernière vidéo
- [ ] Champ du lien limité à 500 caractères (le backend en accepte 2048)
- [ ] Barre latérale : nom et nombre de morceaux d'un set périmés après modification
- [ ] Barre latérale sur téléphone : le menu se rouvre au retour sur la page

## Sprint 14
- [x] Test backend instable « shutdown leaves no process and no temporary file » : à l'arrêt, si le délai de
  grâce expirait, le dossier `.incomplete` vide restait (corrigé dans `downloadService.shutdown`)
- [ ] Lire un fichier local depuis la page d'un set
- [ ] Barre latérale : un set créé depuis « Downloads » n'y apparaît qu'au changement de page

## Sprint 15
- [ ] Choisir à la main parmi les résultats YouTube d'un morceau ignoré (aujourd'hui : coller le lien sur « Downloads »)
- [ ] Un fichier collé à la main sur « Downloads » n'est pas lié au morceau du set
- [ ] Historique des déroulés YouTube conservé après redémarrage
