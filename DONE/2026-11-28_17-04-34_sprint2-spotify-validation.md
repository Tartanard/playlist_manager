# ✅ DONE - Sprint 2 (fin) : Validation avec un vrai compte Spotify

**Date de création** : 2026-11-28 16:42:39
**Sprint** : 2 - Authentification Spotify (reste à faire)
**Statut** : ✅ VALIDÉ par l'utilisateur le 2026-11-28 (points de nettoyage §5 reportés au Sprint 3)
**Contexte** : le code est terminé, voir `DONE/2026-11-28_16-42-39_sprint2-spotify-auth.md`

---

## 1. Spotify Developer Dashboard (~30 min)

- [x] Créer / se connecter à un compte sur [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
- [x] Créer une application (API utilisée : *Web API*)
- [x] Ajouter la Redirect URI (⚠️ **`127.0.0.1`, pas `localhost`** — refusé par Spotify depuis le 27/11/2025) :
  - `http://127.0.0.1:3000/api/auth/spotify/callback`
- [x] Copier `Client ID` et `Client Secret` dans `backend/.env` :
  ```env
  SPOTIFY_CLIENT_ID=...
  SPOTIFY_CLIENT_SECRET=...
  ```
- [x] Si l'application est en *development mode*, ajouter votre compte Spotify dans *User Management*
- [x] Port 3000 déjà pris par une autre appli (« Your Spotify ») : soit l'arrêter, soit utiliser un autre
  port (ex. 3001) et changer **ensemble** `NEXTAUTH_URL` (`frontend/.env.local`), `SPOTIFY_REDIRECT_URI`
  (`backend/.env`) et la Redirect URI du Dashboard, puis `npm run dev -- -p 3001`

## 2. Démarrage

```bash
cd backend && npm run dev     # port 4000
cd frontend && npm run dev    # port 3000 (ou autre, voir ci-dessus)
```
Ouvrir `http://127.0.0.1:3000` (pas `localhost`).

## 3. Tests manuels

- [x] Cliquer sur « Connect Spotify »
- [x] Page de consentement Spotify affichée, avec les 4 scopes
- [x] Autoriser → retour sur la page d'accueil avec « Spotify connected as <nom> »
- [x] Cookie de session NextAuth présent (DevTools → Application → Cookies), `/api/auth/session` renvoie l'utilisateur
- [x] Tokens en DB (`sqlite3 backend/playlist_finder.db "select user_id, platform, expires_at, substr(access_token,1,20) from oauth_tokens"`) et **illisibles** (format `iv:authTag:data`)
- [x] Recharger la page : toujours connecté
- [x] « Disconnect » : badge repasse en déconnecté, ligne supprimée de `oauth_tokens`
- [x] Refuser le consentement sur Spotify → message « You declined the Spotify authorization. »
- [x] Rafraîchissement : forcer l'expiration puis appeler `/api/auth/spotify/status`
  ```bash
  sqlite3 backend/playlist_finder.db "update oauth_tokens set expires_at = datetime('now','+1 minute')"
  ```
  → `status` renvoie `connected: true` et `expires_at` est repoussé d'~1 h

## 4. Tests Postman / curl (backend direct, header `x-internal-secret` = `INTERNAL_API_SECRET` de `backend/.env`)

- [x] `GET http://localhost:4000/api/auth/spotify/login` → `{ authUrl, state }`
- [x] Sans le header → 401
- [x] `GET /callback?code=xxx&state=bad` → 400 `invalid_state`
- [x] `GET /status` et `POST /refresh` avec `x-internal-secret` + `x-user-id: 1`

## 5. Nettoyage / sécurité (recommandé avant de stocker de vrais tokens)

- [ ] Régénérer `ENCRYPTION_KEY` (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`),
  la retirer de `DONE/2026-11-28_16-25-53_sprint1-infrastructure.md` et `SPRINT1_COMPLETE.md`
- [ ] Mettre à jour `PLAN/05-authentication.md` (redirect URIs en `127.0.0.1`, secret interne BFF↔backend)
- [ ] Décider : ajouter un rate limiting sur `/api/auth` (prévu dans PLAN/05, pas dans le Sprint 2)

## 📝 Notes de validation (2026-11-28)

- Le flux fonctionne avec le port **3001** et `127.0.0.1`. Les erreurs rencontrées en chemin :
  `redirect_uri: Not matching configuration` (URI du Dashboard différente de celle envoyée) puis
  `invalid_state` (rechargement d'un ancien onglet Spotify : le `state` ne correspond plus au cookie).
  Procédure fiable : un seul clic sur « Connect Spotify », sans recharger pendant la redirection.
- `allowedDevOrigins: ["127.0.0.1"]` ajouté à `frontend/next.config.ts` (le dev server Next 16 bloque sinon `127.0.0.1`).
- Inexpliqué : une ligne `[BFF] Spotify callback rejected: 502 {}` dans le log du dev server lors d'un essai précédent
  (l'appel backend→Spotify fonctionne). À surveiller ; relever les lignes `[Auth]`/`[Error]` du backend si ça revient.

## 🎯 Critères d'acceptation restants

- [x] Flux OAuth complet avec un vrai compte (login → consentement → callback → session)
- [x] Tokens chiffrés confirmés en DB
- [x] Refresh automatique confirmé sur un vrai token
- [x] Déconnexion confirmée

**Fichier archivé dans** : `DONE/2026-11-28_17-04-34_sprint2-spotify-validation.md`
**Suite** : `TODO/2026-11-28_17-04-34_sprint3-spotify-playlists.md`
