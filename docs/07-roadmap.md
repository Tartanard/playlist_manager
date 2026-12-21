# Roadmap de développement

> L'état réel des sprints est dans [suivi/STATUS.md](./suivi/STATUS.md) : les cases des sprints 1 et 2, pourtant
> terminés, n'ont jamais été cochées ici.

## Sprint 1 : Setup & Infrastructure (Semaine 1)

### Backend
- [x] Initialiser projet Node.js/Express
- [ ] Configurer SQLite avec better-sqlite3
- [ ] Créer migrations pour tables users, oauth_tokens, playlists, tracks, playlist_tracks
- [ ] Setup variables d'environnement (.env)
- [ ] Configurer CORS
- [ ] Middleware de gestion d'erreurs
- [ ] Utilitaire de chiffrement (crypto)

### Frontend
- [ ] Initialiser projet Next.js (App Router)
- [ ] Configurer NextAuth.js
- [ ] Setup Tailwind CSS ou UI library (shadcn/ui)
- [ ] Composants de base (Button, Card, Input)
- [ ] Layout principal avec navigation

### DevOps
- [ ] Scripts npm pour dev (concurrently backend + frontend)
- [ ] ESLint + Prettier
- [ ] Git hooks (husky)
- [ ] README avec instructions de setup

---

## Sprint 2 : Authentification Spotify (Semaine 2)

### Backend
- [ ] Créer application Spotify Developer Dashboard
- [ ] Endpoint `/auth/spotify/login` (génère URL OAuth + PKCE)
- [ ] Endpoint `/auth/spotify/callback` (échange code pour tokens)
- [ ] Service SpotifyService.authenticate()
- [ ] Stockage chiffré des tokens dans DB
- [ ] Tests avec Postman

### Frontend
- [ ] Page d'accueil avec bouton "Connect Spotify"
- [ ] API Route Next.js `/api/auth/spotify/login`
- [ ] API Route Next.js `/api/auth/spotify/callback`
- [ ] Gestion de session avec NextAuth
- [ ] Affichage du statut de connexion
- [ ] Redirection vers dashboard après connexion

### Tests
- [ ] Test du flux OAuth complet
- [ ] Test de rafraîchissement du token
- [ ] Test de déconnexion

---

## Sprint 3 : Récupération playlists Spotify (Semaine 3)

### Backend
- [x] SpotifyService.getUserPlaylists()
- [x] SpotifyService.getPlaylistItems(playlistId) (`/items`, API 2026)
- [x] Pagination automatique (boucle sur `next`)
- [x] Endpoint `/playlists/spotify` (GET)
- [x] Endpoint `/playlists/spotify/:id/tracks` (GET)
- [x] Cache en DB (last_synced_at)
- [x] Gestion des rate limits

### Frontend
- [x] Page `/dashboard` avec liste des playlists
- [x] Composant PlaylistCard
- [x] Appel API `/api/playlists/spotify`
- [x] Loading states
- [x] Empty states (aucune playlist)
- [x] Bouton "Refresh" pour forcer la sync

### Tests
- [x] Récupération de 100+ playlists (pagination)
- [x] Gestion des playlists vides
- [x] Gestion des erreurs API Spotify

---

## Sprint 4 : Détail playlist & Search (Semaine 4)

### Backend
- [x] Détail playlist : route existante `/playlists/spotify/:id/tracks` réutilisée
- [x] Inclure les tracks dans la réponse
- [x] Endpoint `/playlists/search?q=` (GET)

### Frontend
- [x] Page `/playlists/[id]` - détail playlist
- [x] Composant TrackList
- [x] Composant TrackItem (sans preview : non fiable en 2026)
- [x] Barre de recherche dans le dashboard
- [x] Filtres par plateforme
- [x] Tri (nom, date, nombre de tracks)

### Tests
- [x] Affichage de 500+ tracks (virtualisation avec react-window)
- [x] Recherche avec accents/caractères spéciaux

---

> **2026-11-28** : tout ce qui concerne YouTube est mis de côté (les cases restent non cochées).
> SoundCloud : likes et playlists d'un profil, contenu en mémoire seulement, seuls les liens en base (voir
> `docs/04`).

## Sprint 5 : Authentification YouTube + SoundCloud Setup (Semaine 5)

### Backend - YouTube
- [ ] Créer projet Google Cloud Console
- [ ] Activer YouTube Data API v3
- [ ] Endpoint `/auth/youtube/login`
- [ ] Endpoint `/auth/youtube/callback`
- [ ] Service YouTubeService.authenticate()
- [ ] Stockage tokens YouTube

### Backend - SoundCloud
- [x] Installer `soundcloud-core` (npm install soundcloud-core)
- [x] Créer SoundCloudService avec stratégie hybride
- [x] Endpoint `/api/playlists/soundcloud` (GET / POST / DELETE, remplace `/api/soundcloud/*`)
- ~~Endpoint `/api/soundcloud/track?url=`~~ (supprimé, inutilisé)
- [x] Contenu en mémoire, relu au démarrage et sur « Refresh SoundCloud » (remplace le cache 15 min)
- [x] Repli oEmbed + lecteur officiel

### Frontend
- [ ] Bouton "Connect YouTube" sur la page d'accueil
- [ ] API Routes Next.js pour YouTube OAuth
- [ ] Affichage statut connexion YouTube
- [x] Composant `SoundCloudPanel` (lien de profil ou de playlist)
- ~~Helper soundcloud-widget.ts~~ (le lecteur officiel en iframe suffit)

### Tests
- [ ] Flux OAuth YouTube complet
- [ ] Gestion du refresh_token (offline access)
- [x] Import playlist SoundCloud via soundcloud-core
- [x] Repli oEmbed si échec

---

## Sprint 6 : Récupération playlists YouTube + SoundCloud (Semaine 6)

### Backend - YouTube
- [ ] YouTubeService.getUserPlaylists()
- [ ] YouTubeService.getPlaylistVideos(playlistId)
- [ ] Parsing de la durée ISO 8601 (PT4M33S → 273000ms)
- [ ] Extraction artiste/titre depuis video.title
- [ ] Endpoint `/playlists/youtube` (GET)
- [ ] Endpoint `/playlists/youtube/:id/tracks` (GET)
- [ ] Gestion du quota API YouTube (logging)

### Backend - SoundCloud
- ~~Stockage playlists SoundCloud en DB~~ (seuls les liens sont enregistrés)
- [x] Likes, playlists et morceaux SoundCloud en mémoire
- ~~Endpoint POST `/playlists/import-soundcloud`~~ (remplacé par `/api/playlists/soundcloud`)
- [ ] Rate limiting (10 req/min par utilisateur)

### Frontend
- [ ] Intégration playlists YouTube dans le dashboard
- [x] Intégration playlists SoundCloud dans le dashboard
- [x] Badge visuel Spotify vs YouTube vs SoundCloud
- [ ] Tri/filtre par plateforme (3 plateformes)
- ~~Extraction des tracks via Widget API~~ (non nécessaire)

### Tests
- [ ] Parsing correct titre/artiste YouTube
- [ ] Gestion des quotas YouTube (warning si proche limite)
- [x] Import SoundCloud via unofficial API
- [x] Repli oEmbed testé
- [x] Relecture après redémarrage testée

---

## Sprint 7 : Meta-playlists - Création (Semaine 7)

> Morceaux SoundCloud : n'enregistrer que l'identifiant et la provenance (aucun contenu en base). Le titre est
> relu à l'affichage et peut manquer.

### Backend
- [x] Endpoint POST `/meta-playlists` (créer)
- [x] Endpoint POST `/meta-playlists/:id/tracks` (ajouter track)
- [x] Validation : track existe dans DB
- [x] Gestion de l'ordre des tracks (position)

### Frontend
- [x] Page `/meta/create`
- [x] Formulaire nom/description
- [x] Search bar pour trouver des tracks
- [x] Résultats de recherche cross-platform
- [x] Bouton "Add to Meta Playlist"
- [x] Prévisualisation en temps réel
- [x] Bouton "Save"

### Tests
- [x] Ajout de tracks de différentes plateformes
- [x] Validation des duplicatas

---

## Sprint 8 : Meta-playlists - Gestion (Semaine 8)

### Backend
- [x] Endpoint GET `/meta-playlists` (liste)
- [x] Endpoint GET `/meta-playlists/:id` (détail)
- [x] Endpoint PUT `/meta-playlists/:id` (modifier)
- [x] Endpoint DELETE `/meta-playlists/:id/tracks/:platform/:trackId` (retirer track)
- [x] Endpoint PUT `/meta-playlists/:id/reorder` (réorganiser)
- [x] Endpoint DELETE `/meta-playlists/:id` (supprimer)

### Frontend
- [x] Affichage meta-playlists dans dashboard (badge [Meta])
- [x] Page `/meta/[id]/edit`
- [x] Drag & drop pour réorganiser tracks (dnd-kit)
- [x] Bouton "Delete Track"
- [x] Modal de confirmation de suppression

### Tests
- [x] Réorganisation de 100+ tracks
- [x] Suppression avec rollback

---

## Sprint 8 bis (correctif) : Meta-playlists à partir de playlists

> Une meta-playlist peut combiner une playlist de base et d'autres playlists, pas seulement des morceaux isolés.

### Backend
- [x] `sources` à la création (la première = base)
- [x] Endpoint POST `/meta-playlists/:id/sources`
- [x] Ordre conservé, doublons ignorés, tout ou rien

### Frontend
- [x] `/meta/create` : playlist de base + autres playlists
- [x] `/meta/[id]/edit` : « Ajouter une playlist »

### Tests
- [x] Combinaison multi-plateformes, plus de 500 morceaux, source inaccessible

---

## Sprint 9 : Polish & UX (Semaine 9)

### Frontend
- [x] Animations (en CSS, sans Framer Motion ; coupées si « moins d'animations » est demandé)
- [x] Dark mode (système, clair ou sombre)
- [x] Responsive design (mobile)
- [x] Skeleton loaders
- [x] Error boundaries
- [x] Toast notifications (sonner)
- [x] Optimistic updates

### Backend
- [x] Logging structuré (winston)
- [x] Health check endpoint `/health`
- [x] Rate limiting par user

### Tests
- [x] Tests E2E avec Playwright
- [x] Performance testing (Lighthouse)

---

## Sprint 10 : Déploiement MVP (Semaine 10)

> **2026-11-29** : déploiement en local seulement pour le moment ([guide](12-deploiement.md)).

### Infrastructure
- [ ] Dockerfile backend (écrit, avec yt-dlp et ffmpeg, pas encore construit avec Docker)
- [ ] Dockerfile frontend (écrit, pas encore construit avec Docker)
- [ ] Docker Compose (écrit, secrets créés au premier démarrage, pas encore lancé)
- [x] Variables d'environnement production
- [ ] SSL/TLS (Let's Encrypt) — reporté

### Déploiement
- [x] En local sans Docker (`./quick_start.sh prod`)
- [ ] Backend sur Railway / Render / Fly.io — reporté
- [ ] Frontend sur Vercel / Netlify — reporté
- [x] Base de données SQLite
- [x] Backup automatique DB
- [ ] Monitoring (Sentry) — reporté

### Documentation
- [x] README utilisateur ([guide](11-guide-utilisateur.md))
- [x] Guide de déploiement
- [x] API documentation (OpenAPI : `13-api.yaml`, sans interface Swagger servie par l'application)

---

## Phase DJ : retrouver et trier les sons (sprints 11 à 19)

### Sprint 11 : style et structure
- [x] Thème sombre par défaut, couleurs en variables, police Geist
- [x] Barre latérale, composants communs, page « Sources », « set » à la place de « meta playlist »
- [x] Essai avec le vrai compte

### Sprint 12 : téléchargement audio (yt-dlp)
- [x] Backend : liens YouTube collés, m4a ou mp3, file d'attente, annulation
- [x] Page « Downloads » : progression et dossier de destination
- [x] Essai réel avec une de mes vidéos
- [x] Revue de code et de sécurité — faite au Sprint 13

### Sprint 13 : lecteur audio
- [x] Revue de code et de sécurité du téléchargement (reportée au Sprint 12)
- [x] Écouter les fichiers téléchargés depuis la page « Downloads »
- [x] Essai réel (m4a et mp3)

### Sprint 14 : sons téléchargés dans les sets
- [x] Identifiant des fichiers locaux, ajout aux sets, fichiers introuvables signalés

### Sprint 15 : morceaux d'un set retrouvés et téléchargés sur YouTube
- [x] Recherche YouTube par yt-dlp (sans API), choix automatique par la durée, téléchargement
- [x] Fichier lié au morceau du set, lien YouTube affiché

### Sprint 16 : synchronisation automatique
Fiche : `docs/suivi/DONE/2026-12-07_19-53-17_sprint16-synchronisation-automatique.md`
- [x] Playlists Spotify et SoundCloud rafraîchies par un minuteur du backend (`SYNC_EVERY_MINUTES`)
- [x] Sources d'un set gardées ; suivi activé set par set : nouveaux morceaux ajoutés à la fin
- [x] Morceau retiré d'une source gardé et marqué ; morceau retiré à la main jamais remis
- [x] Bilan de la dernière synchronisation, compte Spotify à reconnecter signalé
- [x] Sets suivis : téléchargement YouTube des morceaux sans fichier après chaque synchronisation ; « Refresh » sur un set
- [x] Essai réel

### Sprint 17 : bibliothèque de sons
- [ ] Tableau de tous les sons (fichiers locaux compris), tri et filtres
- [ ] Genre, BPM, tonalité, tags, note et énergie ; tap tempo
- [ ] Playlists dans la barre latérale (filtre de la bibliothèque)

### Sprint 18 : BPM et tonalité automatiques
- [ ] Test de couverture (ReccoBeats), puis intégration

### Sprint 19 : préparation des sets
- [ ] Panneau de set à côté de la bibliothèque, repères d'enchaînement

---

## Backlog Phase 2 (Post-MVP)

### SoundCloud Avancé
- [ ] Migration vers soundcloud-api-ts si accès API officielle obtenu
- [ ] Support des playlists privées SoundCloud (OAuth)
- [ ] Synchronisation automatique des likes SoundCloud

### Téléchargement (légal)
- [ ] Export de liens M3U
- [ ] Offline mode (PWA)
- [ ] Support des playlists Spotify offline (via API Connect)

### Synchronisation
- [ ] Setup BullMQ ou node-cron
- [ ] Job de sync likes Spotify
- [ ] Job de sync likes YouTube
- [ ] Job de sync likes SoundCloud (si OAuth implémenté)
- [ ] Notifications

### Analytics
- [ ] Statistiques d'écoute
- [ ] Top artistes/morceaux
- [ ] Graphiques de tendances

---

## Timeline résumée

| Sprint | Semaine | Focus                            | Livrables                       |
|--------|---------|----------------------------------|---------------------------------|
| 1      | 1       | Setup infrastructure             | Backend + Frontend initialisé    |
| 2      | 2       | Auth Spotify                     | Connexion Spotify OK            |
| 3      | 3       | Playlists Spotify                | Dashboard playlists             |
| 4      | 4       | Détail & Search                  | Navigation complète             |
| 5      | 5       | Auth YouTube + SoundCloud setup  | YouTube OK + SoundCloud import  |
| 6      | 6       | Playlists YouTube + SoundCloud   | **3 plateformes fonctionnelles** |
| 7      | 7       | Meta-playlists create            | Création meta-playlists         |
| 8      | 8       | Meta-playlists manage            | CRUD complet meta               |
| 9      | 9       | Polish UX                        | App production-ready            |
| 10     | 10      | Déploiement                      | **MVP EN LIGNE** 🎉             |

**Estimation totale** : 10 semaines pour un MVP complet et déployé

**Note** : SoundCloud est maintenant inclus dans le MVP (Sprint 5-6) grâce à l'approche hybride soundcloud-core + Widget API.
