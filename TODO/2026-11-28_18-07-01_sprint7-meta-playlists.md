# 📋 TODO - Sprint 7 : Meta-playlists (création)

**Date de création** : 2026-11-28 18:07:01
**Détail** : `PLAN/07-roadmap.md` (Sprint 7)

## 🧹 Reporté
- [ ] Décider : rate limiting sur `/api/auth` et sur l'ajout de liens SoundCloud
- [ ] Surveiller : `[BFF] Spotify callback rejected: 502 {}` (vu une fois au Sprint 2)

## 🔍 Revue de code du Sprint 4 (mineur, rien de bloquant)
- [ ] Refresh de la page détail : enregistre l'ancien `snapshot_id`, la sync suivante re-télécharge la playlist une fois (antérieur au Sprint 4)
- [ ] Type du callback BFF : `email` peut être `null` (typé `string`)
- [ ] Cartes du dashboard : l'infobulle « Tracks not accessible » ne s'affiche plus (carte entièrement cliquable)
- [ ] Règles d'accents dupliquées : `backend/src/utils/text.js` et `frontend/lib/text.ts` (à garder identiques)
- [ ] Aucun test frontend (prévu Sprint 9)

## 📋 Sprint 7
- [x] Backend : créer une meta-playlist, ajouter des morceaux, ordre, doublons
- [x] Backend (avancé du Sprint 8) : liste et détail des meta-playlists
- [x] Routes BFF `/api/meta-playlists`
- [x] Morceaux SoundCloud dans une meta-playlist : n'enregistrer que l'identifiant et la provenance
  (pas de contenu en base ; titre relu à l'affichage, peut manquer)
- [x] Frontend : page `/meta/create`, recherche multi-plateformes, « Add to Meta Playlist »
- [x] Page `/meta/[id]` en lecture seule et liste sur le dashboard (avancé du Sprint 8)
- [ ] Essai avec le vrai compte, puis passage en DONE

## ⏸️ Mis de côté
- YouTube (Sprints 5-6)
