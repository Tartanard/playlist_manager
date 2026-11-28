# 🎵 Playlist Finder

Application web pour centraliser et gérer toutes vos playlists depuis Spotify, YouTube et SoundCloud.

## ✨ Fonctionnalités

- 🎵 **Agrégation multi-plateformes** : Spotify, YouTube, SoundCloud
- 📝 **Meta-playlists** : Créez des playlists combinant différentes plateformes
- 🔄 **Synchronisation automatique** : Synchronisez vos nouveaux likes
- 🔍 **Recherche avancée** : Trouvez vos morceaux facilement
- 📱 **Interface moderne** : Next.js + Tailwind CSS

## 🏗️ Architecture

```
playlist_finder/
├── PLAN/              # Documentation complète (140 KB, 10 fichiers)
├── backend/           # API Node.js/Express
│   ├── src/
│   │   ├── config/    # Database, configuration
│   │   ├── services/  # SoundCloud, Spotify, YouTube services
│   │   ├── routes/    # API routes
│   │   ├── middleware/# Auth, error handling
│   │   └── utils/     # Encryption, utilities
│   └── playlist_finder.db  # SQLite database
│
└── frontend/          # Next.js App (TypeScript + Tailwind)
    └── app/           # App Router
```

## 🚀 Démarrage rapide

### Prérequis

- Node.js 20+
- npm ou yarn

### Installation

```bash
# Cloner le projet
git clone <votre-repo>
cd playlist_finder

# Backend
cd backend
npm install
cp .env.example .env
# Éditer .env avec vos clés API

# Lancer le backend
npm run dev
# → API disponible sur http://localhost:4000

# Frontend (dans un nouveau terminal)
cd ../frontend
npm install
npm run dev
# → App disponible sur http://127.0.0.1:3001
```

### Variables d'environnement requises

**Backend** (`.env`) :

```env
# Générer la clé : node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
ENCRYPTION_KEY=your_encryption_key_here

# Spotify (https://developer.spotify.com/dashboard)
SPOTIFY_CLIENT_ID=your_client_id
SPOTIFY_CLIENT_SECRET=your_client_secret

# YouTube (https://console.cloud.google.com)
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
```

## 📚 Documentation

Toute la documentation est dans le répertoire `/PLAN` :

- **[01-overview.md](./PLAN/01-overview.md)** : Vue d'ensemble du projet
- **[02-architecture.md](./PLAN/02-architecture.md)** : Architecture technique
- **[03-database-schema.md](./PLAN/03-database-schema.md)** : Schéma de base de données
- **[04-api-integrations.md](./PLAN/04-api-integrations.md)** : APIs Spotify, YouTube, SoundCloud
- **[05-authentication.md](./PLAN/05-authentication.md)** : OAuth 2.0 et sécurité
- **[06-features.md](./PLAN/06-features.md)** : Fonctionnalités détaillées
- **[07-roadmap.md](./PLAN/07-roadmap.md)** : Roadmap 10 sprints
- **[08-soundcloud-integration.md](./PLAN/08-soundcloud-integration.md)** : Guide SoundCloud complet
- **[09-quick-start-soundcloud.md](./PLAN/09-quick-start-soundcloud.md)** : Quick start SoundCloud
- **[10-testing-strategy.md](./PLAN/10-testing-strategy.md)** : Stratégie de tests

## 🔧 Stack technique

### Backend
- **Runtime** : Node.js 20+
- **Framework** : Express
- **Database** : SQLite (better-sqlite3)
- **APIs** : soundcloud-core, Spotify SDK, YouTube Data API v3
- **Sécurité** : Chiffrement AES-256-GCM

### Frontend
- **Framework** : Next.js 15 (App Router)
- **Language** : TypeScript
- **Styling** : Tailwind CSS
- **Testing** : Jest + Playwright

## 🎯 Statut actuel

✅ **Sprint 1 : Infrastructure** - COMPLÉTÉ
- [x] Backend Express configuré
- [x] Base de données SQLite initialisée
- [x] Service SoundCloud implémenté
- [x] Routes API SoundCloud fonctionnelles
- [x] Utilitaire de chiffrement
- [x] Middleware CORS et error handling
- [x] Frontend Next.js initialisé

🚧 **Sprint 2 : Authentification Spotify** - EN COURS
- [ ] Configuration Spotify Developer Dashboard
- [ ] Endpoints OAuth Spotify
- [ ] Frontend : bouton Connect Spotify

## 🧪 Tests

```bash
# Backend
cd backend
npm test                # Tous les tests
npm run test:coverage   # Avec couverture

# Frontend
cd frontend
npm test                # Tests unitaires
npm run test:e2e        # Tests E2E (Playwright)
```

## 📝 API Endpoints

### Playlists (appelées par le BFF : `x-internal-secret` + `x-user-id`)

```bash
GET    /api/playlists/spotify[?refresh=true]
GET    /api/playlists/spotify/:id/tracks[?refresh=true]
GET    /api/playlists/soundcloud[?refresh=true]   # likes + playlists, read into memory
POST   /api/playlists/soundcloud            # { "url": profile link or playlist link }
DELETE /api/playlists/soundcloud/profile
GET    /api/playlists/soundcloud/:id/tracks[?refresh=true]   # :id = "likes" or a playlist id
DELETE /api/playlists/soundcloud/:id        # a playlist added by its own link
GET    /api/playlists/search?q=...[&platform=spotify|soundcloud]
```

### Health check

```bash
GET /health
```

## 🔐 Sécurité

- **Chiffrement** : Tokens OAuth chiffrés en AES-256-GCM
- **HTTPS** : Obligatoire en production
- **CORS** : Configuré pour le frontend uniquement
- **Validation** : Validation des entrées sur toutes les routes

## 🤝 Contribution

1. Fork le projet
2. Créer une branche (`git checkout -b feature/ma-feature`)
3. Commit (`git commit -m 'Ajout de ma feature'`)
4. Push (`git push origin feature/ma-feature`)
5. Ouvrir une Pull Request

## 📄 Licence

ISC

## 🙏 Remerciements

- [soundcloud-core](https://github.com/BlazeInferno64/soundcloud-core) pour l'intégration SoundCloud
- Spotify Web API
- YouTube Data API v3

---

**Documentation complète** : Voir le répertoire `/PLAN`
**Problèmes** : Ouvrir une issue sur GitHub
