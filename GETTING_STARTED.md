# 🚀 Guide de démarrage - Playlist Finder

Bienvenue ! Ce guide vous aidera à lancer le projet en quelques minutes.

## 📋 Ce qui a été créé

### ✅ Backend (Node.js/Express)

**9 fichiers créés** :

```
backend/
├── src/
│   ├── config/
│   │   └── database.js           # Configuration SQLite
│   ├── db/
│   │   └── init.js                # Initialisation DB (8 tables)
│   ├── middleware/
│   │   ├── auth.js                # Middleware d'authentification
│   │   └── errorHandler.js        # Gestion globale des erreurs
│   ├── routes/
│   │   └── soundcloud.js          # Routes API SoundCloud
│   ├── services/
│   │   └── soundcloudService.js   # Service SoundCloud (hybride)
│   ├── utils/
│   │   └── encryption.js          # Chiffrement AES-256-GCM
│   ├── app.js                     # Application Express
│   └── server.js                  # Serveur HTTP
├── .env                           # Variables d'environnement
├── .env.example                   # Template .env
└── package.json                   # Dépendances
```

**Fonctionnalités** :
- ✅ SQLite avec 8 tables (users, oauth_tokens, playlists, tracks, etc.)
- ✅ Service SoundCloud avec fallback Widget API
- ✅ Routes API `/api/soundcloud/playlist` et `/api/soundcloud/track`
- ✅ Chiffrement AES-256-GCM pour les tokens
- ✅ CORS configuré
- ✅ Error handling global
- ✅ Logging des requêtes

### ✅ Frontend (Next.js 15 + TypeScript + Tailwind)

**Projet initialisé** :
- Next.js 15 avec App Router
- TypeScript configuré
- Tailwind CSS prêt
- ESLint configuré

### ✅ Documentation (140 KB, 12 fichiers)

Tout dans `/PLAN` :
- Spécifications complètes
- Architecture détaillée
- Schéma de base de données
- Intégration SoundCloud
- Stratégie de tests
- Roadmap 10 sprints

---

## 🏁 Démarrage rapide (5 minutes)

### 1. Installer les dépendances

```bash
# Backend
cd backend
npm install

# Frontend (dans un nouveau terminal)
cd ../frontend
npm install
```

### 2. Configurer le backend

Le fichier `.env` a déjà été créé avec une clé de chiffrement. Vous pouvez commencer immédiatement !

**Optionnel** : Ajoutez vos clés API (Spotify, YouTube) plus tard dans `.env`

### 3. Lancer les serveurs

```bash
# Terminal 1 : Backend
cd backend
npm run dev
# → API disponible sur http://localhost:4000

# Terminal 2 : Frontend
cd frontend
npm run dev
# → App disponible sur http://127.0.0.1:3001
```

### 4. Tester l'API

```bash
# Health check
curl http://localhost:4000/health

# Test SoundCloud (avec une vraie playlist publique)
curl "http://localhost:4000/api/soundcloud/playlist?url=YOUR_SOUNDCLOUD_PLAYLIST_URL&official=true"
```

---

## 🎯 Prochaines étapes

Selon la roadmap (`PLAN/07-roadmap.md`), voici ce qu'il reste à faire :

### Sprint 2 : Authentification Spotify (Semaine 2)

**Backend** :
1. Créer une application sur [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. Copier `SPOTIFY_CLIENT_ID` et `SPOTIFY_CLIENT_SECRET` dans `.env`
3. Créer `src/services/spotifyService.js`
4. Créer routes OAuth `/api/auth/spotify/login` et `/api/auth/spotify/callback`

**Frontend** :
1. Créer `app/api/auth/spotify/login/route.ts`
2. Créer `app/api/auth/spotify/callback/route.ts`
3. Ajouter bouton "Connect Spotify" sur la page d'accueil
4. Configurer NextAuth.js

### Sprint 3 : Récupération playlists Spotify (Semaine 3)

1. Implémenter `SpotifyService.getUserPlaylists()`
2. Implémenter `SpotifyService.getPlaylistTracks(playlistId)`
3. Créer routes `/api/playlists/spotify`
4. Créer page `/dashboard` pour afficher les playlists
5. Stocker les playlists en base de données

### Sprints suivants

Consultez `PLAN/07-roadmap.md` pour le détail complet des 10 sprints.

---

## 📚 Documentation utile

### Pour commencer
- **[README.md](./README.md)** : Vue d'ensemble du projet
- **[PLAN/01-overview.md](./PLAN/01-overview.md)** : Objectifs et stack technique
- **[PLAN/07-roadmap.md](./PLAN/07-roadmap.md)** : Roadmap détaillée

### Pour développer
- **[PLAN/02-architecture.md](./PLAN/02-architecture.md)** : Architecture système
- **[PLAN/03-database-schema.md](./PLAN/03-database-schema.md)** : Schéma DB
- **[PLAN/04-api-integrations.md](./PLAN/04-api-integrations.md)** : APIs externes
- **[PLAN/08-soundcloud-integration.md](./PLAN/08-soundcloud-integration.md)** : Guide SoundCloud

### Pour tester
- **[PLAN/10-testing-strategy.md](./PLAN/10-testing-strategy.md)** : Stratégie de tests complète

---

## 🛠️ Commandes utiles

### Backend

```bash
npm run dev          # Développement avec nodemon
npm start            # Production
npm test             # Tests Jest
npm run test:watch   # Tests en mode watch
npm run test:coverage # Tests avec couverture
```

### Frontend

```bash
npm run dev          # Développement
npm run build        # Build production
npm start            # Production
npm test             # Tests
npm run lint         # ESLint
```

---

## 🔧 Résolution de problèmes

### Le backend ne démarre pas

```bash
# Vérifier que les dépendances sont installées
cd backend
npm install

# Vérifier le fichier .env
cat .env

# Vérifier les logs
npm run dev
```

### Erreur de port déjà utilisé

```bash
# Trouver le processus utilisant le port 4000
lsof -i :4000

# Tuer le processus
kill -9 <PID>
```

### Base de données corrompue

```bash
# Supprimer et recréer
cd backend
rm playlist_finder.db
npm run dev
# La DB sera recréée automatiquement
```

---

## 📞 Besoin d'aide ?

1. Consultez la [documentation complète](./PLAN/README.md)
2. Regardez les [examples de code](./PLAN/08-soundcloud-integration.md)
3. Vérifiez la [roadmap](./PLAN/07-roadmap.md)

---

## ✅ Checklist de validation

Votre environnement est prêt si :

- [ ] Backend démarre sans erreur sur le port 4000
- [ ] Frontend démarre sans erreur sur le port 3001
- [ ] `curl http://localhost:4000/health` retourne `{"status":"ok"}`
- [ ] La base de données `playlist_finder.db` est créée
- [ ] Les 8 tables sont présentes dans la DB
- [ ] Le fichier `.env` existe avec `ENCRYPTION_KEY`

Si tout est ✅, vous êtes prêt pour le **Sprint 2** ! 🎉

---

**Documentation** : `/PLAN`
**Code source** : `/backend` et `/frontend`
**Base de données** : `backend/playlist_finder.db`
