# ✅ DONE - Sprint 2 : Authentification Spotify (code)

**Date** : 2026-11-28 16:42:39
**Sprint** : 2 - Authentification Spotify
**Statut** : 🟡 CODE TERMINÉ — validation manuelle avec un vrai compte Spotify restante
(voir `DONE/2026-11-28_17-04-34_sprint2-spotify-validation.md`)

---

## 📋 Résumé

Le flux OAuth 2.0 Authorization Code + PKCE avec Spotify est implémenté de bout en bout
(backend Express + BFF Next.js + NextAuth + UI). Tout ce qui pouvait être vérifié **sans
identifiants Spotify** l'a été : 52 tests backend + un test de bout en bout réel (backend +
frontend démarrés, endpoints Spotify simulés).

**Non fait, car impossible sans action humaine** : création de l'application sur le
Spotify Developer Dashboard, ajout de `SPOTIFY_CLIENT_ID/SECRET`, tests manuels avec un
vrai compte, tests Postman.

---

## 📋 Tâches complétées

### 🔧 Backend

#### 1. Configuration Spotify Developer Dashboard
- [ ] Créer compte / application / copier Client ID & Secret → **à faire par l'utilisateur** (TODO de validation)
- [x] Variables ajoutées dans `backend/.env.example` : `SPOTIFY_*`, `INTERNAL_API_SECRET`
- [x] `INTERNAL_API_SECRET` généré dans `backend/.env` (et `frontend/.env.local`)
- ⚠️ **Redirect URIs** : Spotify n'accepte plus `localhost` (seulement `127.0.0.1` / `[::1]` en HTTP,
  ou HTTPS) depuis le 27/11/2025. Les URIs du TODO d'origine (`http://localhost:...`) seraient refusées.
  Défauts changés en `http://127.0.0.1:3000/api/auth/spotify/callback`.

#### 2. Service Spotify — `src/services/spotifyService.js`
- [x] Classe `SpotifyService` (+ `SpotifyError` avec `status` et `code`)
- [x] `generateAuthUrl(state, codeVerifier)` — PKCE S256, scopes du plan
- [x] `exchangeCodeForTokens(code, codeVerifier)`
- [x] `refreshToken(refreshToken)`
- [x] `getUserProfile(accessToken)`
- [x] Helpers PKCE : `generateCodeVerifier` (128 car.), `generateCodeChallenge`, `generateState` (16 octets)
- [x] **Refresh automatique** : `getValidAccessToken(userId)` rafraîchit si expiration < 5 min,
  persiste le résultat, conserve l'ancien refresh token si Spotify n'en renvoie pas,
  déduplique les refresh concurrents, supprime les tokens si accès révoqué (`invalid_grant`)

#### 3. Routes OAuth — `src/routes/spotify.js` (montées sur `/api/auth/spotify`)
- [x] `GET /login` — state + code_verifier, stockage 10 min, retourne l'URL
- [x] `GET /callback` — vérifie le state (usage unique), échange le code, profil, upsert user,
  tokens chiffrés. Retourne du **JSON** (le BFF crée la session et redirige — voir « Décisions »)
- [x] `POST /logout` — supprime les tokens
- [x] Bonus : `GET /status` (connecté ? + refresh auto), `POST /refresh` (refresh forcé, utile pour tester)

#### 4. Stockage — `src/models/userModel.js`
- [x] `createUser`, `findUserByEmail`, `findUserById`, `findOrCreateUser`
- [x] `saveTokens` (chiffre, upsert, calcule `expires_at`, garde l'ancien refresh token si absent)
- [x] `getTokens` (déchiffre, flag `expired`)
- [x] `deleteTokens`

#### Fichiers annexes
- [x] `src/utils/oauthStateStore.js` — store en mémoire state → verifier (TTL 10 min, usage unique, max 1000)
- [x] `src/middleware/internalAuth.js` — secret partagé BFF↔backend (comparaison à temps constant, **fail-closed**)
- [x] `src/middleware/errorHandler.js` — expose `code` pour les `SpotifyError` uniquement
- [x] `src/app.js` — routes montées

#### 5. Tests backend
- [x] `tests/services/spotifyService.test.js` — 25 tests (URL, vecteur RFC 7636, échange, refresh,
  profil, refresh auto, chiffrement, falsification GCM)
- [x] `tests/integration/spotify.routes.test.js` — 27 tests (flux complet, state invalide / expiré / rejoué,
  code invalide, refus de consentement, tokens chiffrés en DB, auth interne, status, refresh, logout)

### 🎨 Frontend

#### 1. NextAuth.js (v4.24.15, compatible Next 16)
- [x] `next-auth` installé
- [x] `app/api/auth/[...nextauth]/route.ts` + `lib/auth.ts` : JWT, 30 jours, callbacks `jwt`/`session`
- [x] `frontend/.env.local` (généré) et `frontend/.env.example`
- ⚠️ Le provider **Credentials est présent mais désactivé** (`authorize()` renvoie `null`) — voir « Décisions »

#### 2. Routes API (BFF)
- [x] `GET /api/auth/spotify/login` — appelle le backend, renvoie `authUrl`, pose le cookie `spotify_oauth_state`
- [x] `GET /api/auth/spotify/callback` — vérifie cookie = state, appelle le backend, crée la session NextAuth,
  redirige vers `/` (ou `/?auth_error=<code>`)
- [x] Bonus : `GET /api/auth/spotify/status`, `POST /api/auth/spotify/logout`

#### 3. Page d'accueil — `app/page.tsx`
- [x] Hero, bouton « Connect Spotify », statut de connexion, affichage des erreurs

#### 4. Composants UI
- [x] `components/ui/Button.tsx` (primary / secondary / outline, sm / md / lg)
- [x] `components/ConnectionStatus.tsx` (badge + « Disconnect »)
- [x] `components/SpotifyIcon.tsx`, `components/Providers.tsx` (SessionProvider)

#### 5. Hook — `hooks/useSpotifyAuth.ts`
- [x] `login`, `logout`, `isConnected`, `loading`, `error`, `session`

---

## 🧪 Vérifications effectuées

| Vérification | Résultat |
|---|---|
| `npx jest` (backend) | ✅ 52/52 |
| Couverture des nouveaux fichiers backend | ✅ 87–96 % lignes (`spotifyService` 96 %, `routes/spotify` 95 %, `userModel` 96 %) |
| `tsc --noEmit` + `eslint` (frontend) | ✅ 0 erreur |
| `next build` | ✅ (login forcé en dynamique via `connection()`) |
| Test de bout en bout réel (backend + `next start`, Spotify simulé, DB jetable) | ✅ voir ci-dessous |

**Test de bout en bout (Spotify simulé)** :
- login → URL Spotify + cookie `spotify_oauth_state` ✅
- callback avec `state` falsifié → `/?auth_error=invalid_state` ✅
- callback sans cookie (autre navigateur) → `invalid_state` ✅
- callback valide → 307 vers `/`, cookie de session NextAuth posé ✅
- `/api/auth/session` renvoie l'utilisateur ✅ (le JWT forgé côté serveur est bien lu par NextAuth)
- `/api/auth/spotify/status` → `connected: true` ✅
- tokens en DB chiffrés (aucun clair `AT-1`/`RT-1`) ✅
- appel direct au backend sans secret → 401 ✅
- rejeu du même state → refusé ✅
- code invalide → refusé, rien stocké ✅
- logout → tokens supprimés (0 ligne), session vide, `status` → `authenticated:false` ✅
- page d'accueil rendue avec « Connect Spotify » ✅

**Non vérifié (nécessite Spotify réel)** : page de consentement, échange réel du code, rendu visuel dans un
navigateur (le HTML serveur a été vérifié, pas l'hydratation client ni le style).

---

## 🧭 Décisions et écarts par rapport au TODO

1. **Le backend `/callback` renvoie du JSON, pas une redirection.** Spotify redirige le navigateur
   vers le *frontend* (redirect URI = Next.js) ; c'est le BFF qui appelle le backend, puis crée la
   session et redirige. Une redirection côté backend n'aurait pas pu poser le cookie de session.
2. **Session NextAuth forgée côté serveur** (`encode()` de `next-auth/jwt`) après vérification par le
   backend, au lieu d'un `signIn()` classique : NextAuth v4 ne sait pas ouvrir une session depuis une
   route handler.
3. **Provider Credentials désactivé.** Un login « email seul » sans vérification permettrait de se
   connecter avec n'importe quelle adresse. Il reste déclaré car NextAuth exige un provider.
4. **Secret interne BFF↔backend** (`INTERNAL_API_SECRET`). Les routes du backend ne sont pas appelées
   par le navigateur ; sans ce secret, n'importe quel client local pourrait appeler `/logout` pour un
   `x-user-id` arbitraire. Le vieux `middleware/auth.js` (placeholder, user 1 fictif en dev) n'est
   **pas** utilisé pour ces routes.
5. **Cookie `spotify_oauth_state`** (httpOnly, lax, 10 min) lié au navigateur : empêche le « login CSRF »
   (faire valider à une victime le code d'un attaquant). Non prévu au TODO.
6. **State en mémoire** : un redémarrage du backend invalide les logins en cours (l'utilisateur
   recommence). À remplacer par Redis/DB si plusieurs instances.
7. **Email absent du profil Spotify** → repli sur `<spotify_id>@spotify.invalid` plutôt qu'échec.
8. **Pas de rate limiting** sur `/api/auth` (mentionné dans PLAN/05 mais absent du TODO Sprint 2).
9. Après connexion, redirection vers `/` (le `/dashboard` n'existe qu'au Sprint 3).

---

## ⚠️ Points d'attention pour l'utilisateur

- **Le port 3000 est déjà occupé sur cette machine** par une autre application
  (« Your Spotify », avec aussi le port 8080). Pour lancer ce frontend : libérer le port, ou en choisir un
  autre (ex. 3001) et mettre à jour **à la fois** `NEXTAUTH_URL` (`frontend/.env.local`),
  `SPOTIFY_REDIRECT_URI` (`backend/.env`) **et** la Redirect URI du Dashboard Spotify.
- Naviguer via `http://127.0.0.1:<port>` (pas `localhost`), sinon le cookie de state/session ne
  correspond pas à l'hôte du callback.
- La clé de chiffrement `ENCRYPTION_KEY` est écrite en clair dans la documentation du Sprint 1
  (`DONE/…sprint1-infrastructure.md`, et probablement `SPRINT1_COMPLETE.md`). Comme elle protège les
  tokens, il vaut mieux **la régénérer** avant d'avoir de vrais tokens en base et la retirer de ces
  fichiers. Non modifié ici.
- `PLAN/05-authentication.md` mentionne encore `localhost` dans les redirect URIs — à mettre à jour.

---

## 📂 Fichiers créés / modifiés

```
backend/
  src/services/spotifyService.js        # nouveau
  src/routes/spotify.js                 # nouveau
  src/models/userModel.js               # nouveau
  src/middleware/internalAuth.js        # nouveau
  src/utils/oauthStateStore.js          # nouveau
  src/middleware/errorHandler.js        # modifié (code SpotifyError)
  src/app.js                            # modifié (routes montées)
  tests/helpers/{env,fetchMock}.js      # nouveau
  tests/services/spotifyService.test.js # nouveau (25 tests)
  tests/integration/spotify.routes.test.js # nouveau (27 tests)
  .env.example / .env                   # modifiés (INTERNAL_API_SECRET, redirect URI)
frontend/
  lib/{auth,backend}.ts                 # nouveau
  types/next-auth.d.ts                  # nouveau
  hooks/useSpotifyAuth.ts               # nouveau
  components/{Providers,ConnectionStatus,SpotifyIcon}.tsx, ui/Button.tsx  # nouveau
  app/api/auth/[...nextauth]/route.ts   # nouveau
  app/api/auth/spotify/{login,callback,status,logout}/route.ts  # nouveau
  app/page.tsx, app/layout.tsx          # modifiés
  .env.local / .env.example / .gitignore  # nouveau / modifié (.env.example versionnable)
  package.json                          # next-auth ^4.24.15
```

## 📊 Métriques

| Métrique | Valeur |
|----------|--------|
| Fichiers source ajoutés | 5 backend + 14 frontend |
| Lignes de code (hors tests) | ~780 backend+frontend |
| Lignes de tests | ~680 |
| Tests backend | 52 (tous verts) |
| Endpoints ajoutés | 5 backend (`login`, `callback`, `status`, `refresh`, `logout`) + 4 BFF |
| Dépendance ajoutée | `next-auth` 4.24.15 |

---

## 🚀 Suite

1. Dérouler `DONE/2026-11-28_17-04-34_sprint2-spotify-validation.md` (Dashboard Spotify + tests manuels).
2. Une fois validé : Sprint 3 — récupération des playlists Spotify
   (`SpotifyService.getUserPlaylists()`, qui peut s'appuyer sur `getValidAccessToken(userId)`).

**Fichier archivé dans** : `DONE/2026-11-28_16-42-39_sprint2-spotify-auth.md`
