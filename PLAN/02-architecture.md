# Architecture technique

## Architecture globale

```
┌─────────────────────────────────────────────────────────────┐
│                        CLIENT (Next.js)                      │
│  ┌────────────┐  ┌────────────┐  ┌──────────────────────┐  │
│  │   Pages    │  │ Components │  │   API Routes (BFF)   │  │
│  │ Dashboard  │  │  Playlist  │  │   /api/auth/*        │  │
│  │ Meta       │  │   Track    │  │   /api/playlists/*   │  │
│  └────────────┘  └────────────┘  └──────────────────────┘  │
└───────────────────────────────┬─────────────────────────────┘
                                │
                                │ HTTP/REST
                                │
┌───────────────────────────────▼─────────────────────────────┐
│                    BACKEND (Express API)                     │
│  ┌────────────────────────────────────────────────────────┐ │
│  │                   Routes & Controllers                  │ │
│  ├────────────────────────────────────────────────────────┤ │
│  │                   Service Layer                         │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐ │ │
│  │  │ Spotify  │  │ YouTube  │  │   SoundCloud         │ │ │
│  │  │ Service  │  │ Service  │  │   Service            │ │ │
│  │  └──────────┘  └──────────┘  └──────────────────────┘ │ │
│  │  ┌──────────────────────────────────────────────────┐ │ │
│  │  │          Sync Service (Phase 4)                   │ │ │
│  │  └──────────────────────────────────────────────────┘ │ │
│  ├────────────────────────────────────────────────────────┤ │
│  │                   Data Layer                            │ │
│  │  ┌──────────────────────────────────────────────────┐ │ │
│  │  │            SQLite Database (via better-sqlite3)   │ │ │
│  │  └──────────────────────────────────────────────────┘ │ │
│  └────────────────────────────────────────────────────────┘ │
└───────────────────────────────┬─────────────────────────────┘
                                │
                                │ OAuth 2.0 / API Calls
                                │
┌───────────────────────────────▼─────────────────────────────┐
│              SERVICES EXTERNES                               │
│  ┌────────────┐  ┌────────────┐  ┌──────────────────────┐  │
│  │  Spotify   │  │  YouTube   │  │   SoundCloud         │  │
│  │    API     │  │   API      │  │      API             │  │
│  └────────────┘  └────────────┘  └──────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Structure des répertoires

```
playlist_finder/
├── PLAN/                      # Documentation et spécifications
├── backend/
│   ├── src/
│   │   ├── config/           # Configuration (DB, OAuth clients)
│   │   ├── controllers/      # Logique des routes
│   │   ├── services/         # Services métier (Spotify, YouTube, etc.)
│   │   ├── models/           # Modèles de données
│   │   ├── routes/           # Définition des routes Express
│   │   ├── middleware/       # Auth, validation, error handling
│   │   ├── utils/            # Utilitaires (encryption, etc.)
│   │   └── db/               # Migrations et seeders SQLite
│   ├── package.json
│   └── server.js             # Point d'entrée
│
└── frontend/
    ├── src/
    │   ├── app/              # Next.js App Router
    │   │   ├── page.tsx      # Page d'accueil
    │   │   ├── dashboard/    # Dashboard playlists
    │   │   ├── meta/         # Gestion meta-playlists
    │   │   └── api/          # API Routes Next.js (BFF)
    │   ├── components/       # Composants React réutilisables
    │   ├── lib/              # Utilitaires frontend
    │   └── types/            # Types TypeScript
    ├── package.json
    └── next.config.js

```

## Communication Frontend-Backend

- Le frontend Next.js utilise ses propres API Routes (`/api/*`) comme Backend For Frontend (BFF)
- Ces API Routes communiquent avec le backend Express
- Avantages :
  - Tokens OAuth stockés côté serveur Next.js (plus sécurisé)
  - Peut gérer la session utilisateur
  - Simplifie les CORS

## Flux de données

1. **Authentification** :
   - User clique "Connect Spotify"
   - Next.js API Route redirige vers OAuth Spotify
   - Callback stocke le token en session sécurisée
   - Backend Express reçoit le token pour les appels API

2. **Récupération playlists** :
   - Frontend appelle `/api/playlists/spotify`
   - Next.js API route appelle le backend Express
   - Backend appelle l'API Spotify et met en cache dans SQLite
   - Retourne les données au frontend

3. **Meta-playlists** :
   - Stockées uniquement en base de données locale
   - Référencent des tracks de différentes sources
