# ✅ DONE - Sprint 8 bis (correctif) : Meta-playlists à partir de playlists

**Date de création** : 2026-11-28 22:53:11
**Détail** : `docs/07-roadmap.md` (Sprint 8 bis)

## 🐛 Problème
Une meta-playlist ne se construit que morceau par morceau (recherche puis « Add »).
Attendu : partir d'une **playlist de base** et la combiner avec d'autres playlists.

## Règles (retenues le 2026-11-29)
- Copie au moment de l'ajout : la meta-playlist ne suit pas les changements des playlists sources
- Ordre : la base d'abord, puis les autres dans l'ordre choisi, chacune dans son ordre ; ajouts manuels à la fin
- Doublon (même plateforme et même identifiant) : gardé une seule fois, à sa première place
- Un même titre présent sur Spotify et SoundCloud reste en double
- Sources : playlists Spotify et SoundCloud (likes SoundCloud compris), plateformes mélangées possibles
- La création sans playlist de base (morceau par morceau) reste possible
- Tout ou rien : si une source est illisible, rien n'est créé ni ajouté

## 📋 Backend
- [x] `POST /meta-playlists` accepte `sources: [{platform, id}]` (la première = base), en plus de `tracks`
- [x] `POST /meta-playlists/:id/sources` : ajouter des playlists à une meta existante -> `{playlist, added, duplicates}`
- [x] Le serveur lit lui-même les morceaux des sources (la limite de 500 `tracks` par requête ne les concerne pas)
- [x] Spotify jamais lue (`items_accessible` NULL) : la synchroniser avant la copie
- [x] Spotify suivie mais non possédée : refus avec un message clair
- [x] SoundCloud pas encore lue : la charger (`library.tracks`), aucun contenu écrit en base
- [x] Refuser la source d'un autre utilisateur (404) ; borner le nombre de sources par requête
- [x] Route BFF `/api/meta-playlists/[id]/sources` + messages d'erreur dans `lib/errors.ts`

## 🖥️ Frontend
- [x] `/meta/create` : choisir la playlist de base, puis d'autres playlists (ordre visible, retrait possible)
- [x] Aperçu avant « Save » : sources et nombre de morceaux (doublons déduits après enregistrement)
- [x] Retirer un morceau venant d'une source : après enregistrement, dans `/meta/[id]/edit`
- [x] `/meta/[id]/edit` : « Ajouter une playlist », avec le nombre de morceaux ajoutés et ignorés

## 🧪 Tests
- [x] Base + 2 sources : ordre et doublons
- [x] Mélange Spotify + SoundCloud ; plus de 500 morceaux
- [x] Source non accessible, inconnue ou d'un autre utilisateur : rien n'est enregistré
- [x] Essai avec le vrai compte : validé par l'utilisateur le 2026-11-29

## Choix faits
- 20 playlists sources au plus par requête
- La copie part de ce que l'application a déjà lu : « Refresh » avant, si la playlist a changé
- Les pages d'une meta-playlist ne sont pas virtualisées : à surveiller avec de très grosses playlists

## ⏸️ Hors périmètre
- Synchronisation automatique avec les sources
- Une meta-playlist comme source d'une autre
- Titres likés Spotify (pas synchronisés aujourd'hui)
