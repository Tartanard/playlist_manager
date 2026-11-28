# 📊 PROJECT STATUS - Playlist Finder

**Dernière mise à jour** : 2026-11-28 18:31:04

---

## 🎯 Vue d'ensemble

| Propriété | Valeur |
|-----------|--------|
| Nom du projet | Playlist Finder |
| Version | 0.1.0 (MVP en cours) |
| Sprint actuel | Sprint 7 🟡 (code fait, à essayer avec le vrai compte) |
| Statut global | 🟢 En développement |
| Plateformes cibles | Spotify, SoundCloud (YouTube mis de côté) |
| Stack | Node.js, Express, SQLite, Next.js, TypeScript |

---

## 📈 Progression globale

```
Sprint 1  ████████████████████ 100% ✅
Sprint 2  ████████████████████ 100% ✅
Sprint 3  ████████████████████ 100% ✅
Sprint 4  ████████████████████ 100% ✅
Sprint 5  ████████████████████ SoundCloud ✅ (YouTube ⏸️)
Sprint 6  ████████████████████ SoundCloud ✅ (YouTube ⏸️)
Sprint 7  ████████████████████  Code ✅ / essai réel ⏳
Sprint 8  ░░░░░░░░░░░░░░░░░░░░   0% ⏳
Sprint 9  ░░░░░░░░░░░░░░░░░░░░   0% ⏳
Sprint 10 ░░░░░░░░░░░░░░░░░░░░   0% ⏳

Progression MVP : Sprints 1-4 complets, 5-6 sans YouTube
```

---

## ✅ Sprint 1 : Setup & Infrastructure (TERMINÉ)

**Durée** : 1 jour (prévu : 1 semaine)
**Statut** : ✅ 100% Complete

### Livrables

- ✅ Backend Node.js/Express opérationnel
- ✅ Base de données SQLite avec 8 tables
- ✅ Service SoundCloud avec approche hybride
- ✅ Routes API SoundCloud fonctionnelles
- ✅ Chiffrement AES-256-GCM implémenté
- ✅ Frontend Next.js 15 initialisé
- ✅ Documentation exhaustive (144 KB)

**Fichier détaillé** : `DONE/2026-11-28_16-25-53_sprint1-infrastructure.md`

---

## ✅ Sprint 2 : Authentification Spotify (TERMINÉ)

**Durée prévue** : 1 semaine
**Statut** : ✅ Validé avec un vrai compte Spotify le 2026-11-28

### Objectifs

- [x] Configuration Spotify Developer Dashboard
- [x] OAuth 2.0 avec PKCE (backend)
- [x] Stockage sécurisé des tokens (AES-256-GCM) + refresh automatique
- [x] NextAuth.js (frontend, JWT 30 jours)
- [x] Page d'accueil avec bouton "Connect Spotify"
- [x] Tests manuels avec Spotify réel

**Rapport** : `DONE/2026-11-28_16-42-39_sprint2-spotify-auth.md`
**Validation** : `DONE/2026-11-28_17-04-34_sprint2-spotify-validation.md`
**Sprint suivant** : `TODO/2026-11-28_17-04-34_sprint3-spotify-playlists.md` (⏳ playlists Spotify)

> ⚠️ Spotify refuse les redirect URIs `localhost` : utiliser `http://127.0.0.1:3001/...`.
> ⚠️ Le port 3000 est déjà occupé sur la machine de dev par une autre application : l'app tourne sur **3001**.

---

## ✅ Sprint 3 : Récupération playlists Spotify (TERMINÉ)

**Statut** : ✅ Code terminé, sync validée sur le vrai compte (76 playlists, 904 morceaux avec ISRC)

- [x] Pagination, gestion 401 / 403 / 429 (`Retry-After`), endpoint `/items` (API 2026)
- [x] Cache en DB (playlists, tracks, ISRC), resync seulement si `snapshot_id` change
- [x] Routes `GET /api/playlists/spotify` et `/api/playlists/spotify/:id/tracks` + BFF
- [x] Page `/dashboard`, `PlaylistCard`, états chargement / vide / erreur, bouton « Refresh »
- [x] Port figé sur 3001
- [x] 93 tests backend verts ; `tsc` / `eslint` / `next build` OK

**Rapport** : `DONE/2026-11-28_17-15-43_sprint3-spotify-playlists.md`
**Sprint suivant** : `TODO/2026-11-28_17-48-08_sprint5-youtube-soundcloud.md`

> ⚠️ Spotify (Development Mode) ne donne le contenu que des playlists possédées ou collaboratives :
> les playlists suivies sont affichées avec le badge « Tracks not accessible ».

---

## ✅ Sprint 4 : Détail playlist & Search (TERMINÉ)

**Statut** : ✅ Code terminé (106 tests), revue de code faite (aucun bug bloquant), vérifié avec le vrai compte

- [x] Page `/playlists/[id]`, liste virtualisée, recherche, filtre, tri
- [x] Compte identifié par l'ID Spotify

**Rapport** : `DONE/2026-11-28_17-48-08_sprint4-detail-search.md`

---

## ✅ Sprints 5-6 : SoundCloud (YouTube mis de côté)

**Statut** : ✅ Code terminé (138 tests), vérifié dans l'application

**Rapport** : `DONE/2026-11-28_18-07-01_sprint5-soundcloud.md`

---

## 📂 Structure du projet

```
playlist_finder/
├── .claude.json              # 🤖 Configuration workflow Claude
├── PLAN/                     # 📚 Documentation (144 KB, 14 fichiers)
├── TODO/                     # 📋 Tâches à faire (par sprint)
├── DONE/                     # ✅ Tâches terminées (par sprint)
├── backend/                  # 🔧 API Node.js/Express
│   ├── src/                  # Code source (9 fichiers)
│   ├── .env                  # Variables d'environnement
│   └── playlist_finder.db    # Base de données SQLite
├── frontend/                 # 🎨 Application Next.js
├── README.md                 # Documentation principale
├── GETTING_STARTED.md        # Guide de démarrage
├── SPRINT1_COMPLETE.md       # Récap Sprint 1
└── PROJECT_STATUS.md         # Ce fichier
```

---

## 🔧 Composants techniques

### Backend (✅ Opérationnel)

| Composant | Statut | Description |
|-----------|--------|-------------|
| Express Server | ✅ | Port 4000, CORS configuré |
| SQLite Database | ✅ | 8 tables, WAL mode, FK ON |
| SoundCloud Service | ✅ | Contenu en mémoire, seuls les liens en base |
| Encryption Utils | ✅ | AES-256-GCM |
| Error Handler | ✅ | Global middleware |
| Auth Middleware | ✅ | `internalAuth` (secret BFF↔backend) |
| Spotify Service | ✅ | OAuth PKCE, refresh auto, playlists + sync + recherche |

### Frontend (🟡 Initialisé)

| Composant | Statut | Description |
|-----------|--------|-------------|
| Next.js 15 | ✅ | App Router |
| TypeScript | ✅ | Configuré |
| Tailwind CSS | ✅ | Configuré |
| NextAuth.js | ✅ | v4, JWT, session forgée par le BFF |
| Page d'accueil + Connect Spotify | ✅ | Sprint 2 |
| Composants UI | 🟡 | Button, ConnectionStatus, PlaylistCard, TrackList, TrackItem, ErrorBanner |

### APIs externes

| Plateforme | Statut | Commentaire |
|-----------|--------|-------------|
| **Spotify** | ✅ | Auth (Sprint 2) + playlists et morceaux (Sprint 3) |
| **YouTube** | ⏸️ | Mis de côté |
| **SoundCloud** | ✅ | Likes + playlists d'un profil, en mémoire (non officiel) |

---

## 📊 Métriques du code

| Métrique | Valeur |
|----------|--------|
| Fichiers créés | 26+ |
| Lignes de code | ~600 (Sprint 1) + ~780 (Sprint 2) |
| Documentation | 144 KB (14 fichiers) |
| Dépendances | 10 (backend) + 12 (frontend) |
| Tables DB | 8 |
| API endpoints | Spotify auth + playlists, SoundCloud, recherche |

---

## 🧪 Tests

### Backend

**157 tests verts** (7 suites). Détail ci-dessous daté du Sprint 2.

| Type | Statut | Coverage |
|------|--------|----------|
| Unitaires | 🟡 | 25 tests Spotify (service + stockage), ~96% sur les nouveaux fichiers |
| Intégration | 🟡 | 27 tests des routes OAuth ; reste SoundCloud (Sprint 9) |
| E2E | ⏳ | 0% (Sprint 9) |

### Frontend

| Type | Statut | Coverage |
|------|--------|----------|
| Composants | ⏳ | 0% (Sprint 9) |
| E2E (Playwright) | ⏳ | 0% (Sprint 9) |

**Objectif global** : 70% coverage

---

## 🚀 Prochaines étapes

### Immédiat

1. Sprint 7 : essayer les meta-playlists avec le vrai compte
2. Sprint 8 : modifier, réorganiser, supprimer

### Long terme (Sprints 7-10)

- Meta-playlists
- Polish UX
- Tests complets
- Déploiement en production

---

## 📚 Documentation disponible

### Guides utilisateur

- **[README.md](./README.md)** - Vue d'ensemble du projet
- **[GETTING_STARTED.md](./GETTING_STARTED.md)** - Démarrage en 5 minutes
- **[SPRINT1_COMPLETE.md](./SPRINT1_COMPLETE.md)** - Récapitulatif Sprint 1

### Documentation technique

- **[PLAN/](./PLAN/)** - Documentation complète (144 KB)
  - 01-overview.md - Vue d'ensemble
  - 02-architecture.md - Architecture système
  - 03-database-schema.md - Schéma DB
  - 04-api-integrations.md - APIs externes
  - 05-authentication.md - OAuth et sécurité
  - 06-features.md - Fonctionnalités
  - 07-roadmap.md - Planning 10 sprints
  - 08-soundcloud-integration.md - Guide SoundCloud
  - 09-quick-start-soundcloud.md - Quick start
  - 10-testing-strategy.md - Tests

### Suivi de projet

- **[TODO/](./TODO/)** - Tâches à faire (par sprint, datées)
- **[DONE/](./DONE/)** - Tâches terminées (par sprint, datées)
- **[.claude.json](./.claude.json)** - Workflow Claude et procédures

---

## 🔐 Sécurité

| Aspect | Implémentation |
|--------|----------------|
| Encryption | ✅ AES-256-GCM |
| Tokens OAuth | ✅ Chiffrés en DB (+ refresh auto) |
| OAuth state / PKCE | ✅ Usage unique, TTL 10 min, lié au navigateur par cookie |
| Backend ← BFF | ✅ Secret partagé `INTERNAL_API_SECRET` (fail-closed) |
| CORS | ✅ Restreint au frontend |
| Variables sensibles | ✅ .env (non versionné) |
| HTTPS | ⏳ Production (Sprint 10) |

**Clé de chiffrement générée** : Stockée dans `backend/.env`

---

## 🛠️ Commandes utiles

### Développement

```bash
# Backend (port 4000)
cd backend && npm run dev

# Frontend (port 3001)
cd frontend && npm run dev   # port 3001 (le 3000 est pris), ouvrir http://127.0.0.1:3001

# Tests
npm test
```

### Production

```bash
# Backend
cd backend && npm start

# Frontend
cd frontend && npm run build && npm start
```

---

## 📞 Support

- **Documentation complète** : `/PLAN/README.md`
- **Guide démarrage** : `GETTING_STARTED.md`
- **Roadmap** : `PLAN/07-roadmap.md`
- **TODO actuel** : `TODO/2026-11-28_18-07-01_sprint7-meta-playlists.md`

---

## 🎯 Objectifs MVP (10 sprints)

**Timeline** : 10 semaines
**Statut** : sprints 1-4 complets, 5-6 sans YouTube

### MVP inclut :

- ✅ Infrastructure (Sprint 1)
- ✅ Authentification Spotify (Sprint 2)
- ✅ Playlists Spotify (Sprint 3)
- ✅ Détail & Search (Sprint 4)
- ✅ SoundCloud (Sprints 5-6) · ⏸️ YouTube
- ⏳ Meta-playlists (Sprints 7-8)
- ⏳ Polish & Déploiement (Sprints 9-10)

---

**Dernière mise à jour** : 2026-11-28 18:31:04
**Prochaine révision** : Fin Sprint 7
