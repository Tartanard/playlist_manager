# 📋 TODO - Sprint 5 : Auth YouTube + SoundCloud

**Date de création** : 2026-11-28 17:48:08
**Détail** : `PLAN/07-roadmap.md` (Sprint 5)

## 🧹 Reporté (à faire en premier)
- [x] Vérifier le Sprint 4 avec le vrai compte (fait le 2026-11-28)
- [x] **Régénérer `ENCRYPTION_KEY`** (fait le 2026-11-28 : nouvelle clé, ancienne retirée de la doc, reconnexion Spotify)
- [x] Mettre le projet sous git (fait le 2026-11-28, dépôt local sans distant)
- [ ] Décider : rate limiting sur `/api/auth`
- [ ] Surveiller : `[BFF] Spotify callback rejected: 502 {}` (vu une fois au Sprint 2)

## 🔍 Revue de code du Sprint 4 (mineur, rien de bloquant)
- [x] Se reconnecter à Spotify pour rattacher le compte à son ID (fait le 2026-11-28)
- [ ] Refresh de la page détail : enregistre l'ancien `snapshot_id`, la sync suivante re-télécharge la playlist une fois (antérieur au Sprint 4)
- [ ] Type du callback BFF : `email` peut être `null` (typé `string`)
- [ ] Recherche : le total de morceaux ignore le filtre plateforme (visible seulement avec YouTube)
- [ ] Cartes du dashboard : l'infobulle « Tracks not accessible » ne s'affiche plus (carte entièrement cliquable)
- [ ] Règles d'accents dupliquées : `backend/src/utils/text.js` et `frontend/lib/text.ts` (à garder identiques)
- [ ] Aucun test frontend (prévu Sprint 9)

## 📋 Sprint 5
- [ ] Projet Google Cloud + YouTube Data API v3
- [ ] OAuth YouTube (login, callback, stockage des tokens, BFF, bouton « Connect YouTube »)
- [ ] Import SoundCloud par URL (composant, cache, repli Widget / oEmbed)
