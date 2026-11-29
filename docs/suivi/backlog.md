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
- [ ] Mise en ligne : HTTPS, hébergeur, sauvegarde hors machine, monitoring
- [ ] Images Docker : le frontend et le backend ne redémarrent pas sur un healthcheck en échec
