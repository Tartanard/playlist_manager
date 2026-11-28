# ✅ DONE - Sprint 3 : Récupération des playlists Spotify

**Date de création** : 2026-11-28 17:04:34 (TODO) → terminé le 2026-11-28 17:15:43
**Sprint** : 3 - Récupération playlists Spotify
**Statut** : ✅ Code terminé, sync testée sur le vrai compte (backend). Affichage `/dashboard` à vérifier dans le navigateur.

---

## 🎯 Résultat

Après connexion, l'utilisateur arrive sur `/dashboard` et voit ses playlists Spotify. Les morceaux des playlists
possédées / collaboratives sont enregistrés en base (avec ISRC) et « Refresh » resynchronise sans doublon.

**Test réel (compte de dev)** : 76 playlists, 49 lues (904 morceaux, 100 % avec ISRC, 1 078 liens),
27 suivies marquées « non accessibles ». Première sync : 19 s ; refresh : 0,9 s (aucune playlist modifiée).

---

## 📋 Backend

### `src/services/spotifyService.js`
- [x] `apiGet(userId, pathOrUrl)` : token via `getValidAccessToken`, puis
  - 401 → refresh du token **une fois** puis nouvel essai ; accès révoqué → 401 `reauth_required` (tokens supprimés)
  - 429 → attend `Retry-After` (2 s × essai si absent), 4 essais max ; `Retry-After` > 30 s ou `QUOTA_EXCEEDED` → 429 immédiat (`rate_limited` / `quota_exceeded`, avec `retryAfter`)
  - 403 → `forbidden`, 404 → `not_found`, 5xx → 502
  - refuse d'envoyer le token ailleurs que sur `https://api.spotify.com/v1/` (URL `next`)
- [x] `getAllPages()` : suit `next` en **boucle** (garde-fou 400 pages)
- [x] `getUserPlaylists(userId)` : `/me/playlists?limit=50` ; accepte `items.total` (2026) et `tracks.total`
- [x] `getPlaylistItems(userId, id)` : **`/items`**, `limit=50`, `market=from_token` (env `SPOTIFY_MARKET`), champ `item` (ou `track`) ;
  403 → `{ accessible: false }` (pas une erreur) ; ignore `item: null`, épisodes, fichiers locaux (positions conservées)
- [x] `getCurrentUserId()` (`/me`) pour savoir quelles playlists sont possédées

### `src/services/spotifySyncService.js` (nouveau)
- [x] Sync complète : liste → cache, puis morceaux des playlists **possédées ou collaboratives** seulement
- [x] Playlists suivies : marquées non accessibles **sans appel** Spotify (évite 27 × 403)
- [x] Morceaux re-téléchargés seulement si le `snapshot_id` a changé
- [x] Appels séquentiels (rate limit) ; deux syncs simultanées d'un même utilisateur partagent la même promesse

### `src/models/playlistModel.js` (nouveau) + migration `src/db/init.js`
- [x] Colonnes ajoutées à `playlists` (via `ALTER TABLE`, migration testée sur une copie de la vraie base) :
  `owner_name`, `is_owner`, `collaborative`, `external_url`, `snapshot_id`, `items_accessible`, `tracks_synced_at`
- [x] Nouvelle table `platform_syncs(user_id, platform, last_synced_at)` : date de sync même sans playlist
- [x] Upsert playlists / tracks / playlist_tracks en transaction ; un ISRC connu n'est jamais effacé
- [x] **Doublons** : décision = garder `UNIQUE(playlist_id, track_id)`, un morceau présent 2 fois est stocké une fois
  (1ʳᵉ position). `track_count` garde le total Spotify. Ex. réel : « Mes titres Shazam » 62 annoncés / 50 uniques
- [x] Playlists disparues supprimées (cascade) + morceaux orphelins supprimés

### `src/routes/playlists.js` (nouveau, protégé par `internalAuth`)
- [x] `GET /api/playlists/spotify` : depuis le cache ; sync si jamais synchronisé ou `?refresh=true`
  → `{ playlists, lastSyncedAt, synced, stats? }`
- [x] `GET /api/playlists/spotify/:id/tracks[?refresh=true]` (`:id` = ID Spotify) : 404 si la playlist n'est pas dans le cache **de l'utilisateur**
- [x] `errorHandler` : renvoie `retryAfter` + en-tête `Retry-After` pour les 429

---

## 📋 Frontend

- [x] `lib/bff.ts` : `proxyGet()` (session NextAuth → `x-user-id`, statut transmis, `stack` jamais transmis)
- [x] BFF `app/api/playlists/spotify/route.ts` et `app/api/playlists/spotify/[id]/tracks/route.ts`
- [x] Page `/dashboard` (client) : retour à l'accueil si non connecté ; redirection vers `/dashboard` après login
- [x] `components/PlaylistCard.tsx` (cover, nom, nb de morceaux, propriétaire, badges « Collaborative » / « Tracks not accessible ») + squelette
- [x] `hooks/useSpotifyPlaylists.ts` : chargement, vide, erreur, 401 → bouton « Reconnect Spotify », 429 → délai affiché
- [x] Bouton « Refresh » ; lien « Open my playlists » sur l'accueil une fois connecté
- [x] `types/playlist.ts`

## 🧹 Reporté du Sprint 2

- [x] Port figé sur **3001** : `npm run dev` / `start` avec `-p 3001`, `NEXTAUTH_URL`, `SPOTIFY_REDIRECT_URI`,
  `FRONTEND_URL`, `CORS_ORIGIN` (+ `.env.example` et valeurs par défaut du code)
- [ ] Régénérer `ENCRYPTION_KEY` → **reporté** (demande une action manuelle : Disconnect, nouvelle clé, reconnexion)
- [ ] Identifier le compte par l'ID Spotify → reporté
- [ ] Mettre à jour `PLAN/04` et `PLAN/05` → reporté
- [ ] Rate limiting `/api/auth`, surveillance du 502 du callback → reportés

---

## 🧪 Tests

`cd backend && npm test` → **93 tests verts** (52 existants + 41 nouveaux)

- `tests/services/spotifyApi.test.js` (20) : pagination 120 playlists / 120 morceaux, mapping, `item: null` / épisode / local,
  sans ISRC, playlist vide, 403, 404, 429 avec / sans `Retry-After`, 429 répétés, `Retry-After` long, quota,
  401 → refresh, accès révoqué, 5xx, URL non-Spotify refusée
- `tests/integration/playlists.routes.test.js` (21) : cache, 130 playlists + 75 morceaux, compte vide, suivie / collaborative,
  403 sur une playlist possédée, doublon, refresh sans doublon + snapshot inchangé, suppression + orphelins,
  ISRC conservé, 429 et 401 de bout en bout, sync concurrente, **isolation entre utilisateurs**
- `tests/helpers/fakeSpotify.js` : faux Spotify paginé et programmable

Frontend : `tsc --noEmit`, `eslint`, `next build` sans erreur ni warning.

## 🎯 Critères d'acceptation

- [x] `/dashboard` affiche les playlists du compte connecté (API vérifiée ; rendu à vérifier dans le navigateur)
- [x] Les morceaux des playlists possédées / collaboratives sont en base avec leur ISRC
- [x] « Refresh » resynchronise sans créer de doublons
- [x] Erreurs Spotify (403, 429, accès révoqué) gérées et affichées
- [x] Tests backend verts, `tsc` / `eslint` / `next build` OK

## ✋ Test manuel restant

- [ ] Ouvrir `http://127.0.0.1:3001/dashboard`, vérifier l'affichage et cliquer « Refresh »
- [ ] Vérifier que la Redirect URI `http://127.0.0.1:3001/api/auth/spotify/callback` est bien enregistrée dans le Spotify Dashboard
