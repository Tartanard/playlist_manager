# Fonctionnalités détaillées

## Phase 1 : MVP - Affichage des playlists

### Feature 1.1 : Authentification multi-plateforme

**User Story** :
En tant qu'utilisateur, je veux me connecter à mes comptes Spotify et YouTube pour accéder à mes playlists.

**Critères d'acceptation** :
- [ ] Bouton "Connect Spotify" sur la page d'accueil
- [ ] Bouton "Connect YouTube" sur la page d'accueil
- [ ] Redirection OAuth fonctionnelle
- [ ] Stockage sécurisé des tokens
- [ ] Indication visuelle de connexion réussie
- [ ] Possibilité de déconnecter un compte

**UI/UX** :
```
┌─────────────────────────────────────┐
│         Playlist Finder             │
├─────────────────────────────────────┤
│                                     │
│  Connectez vos comptes :            │
│                                     │
│  ┌────────────────────────────┐    │
│  │ [Spotify Icon] Connect     │    │
│  │        Spotify     ✓       │    │
│  └────────────────────────────┘    │
│                                     │
│  ┌────────────────────────────┐    │
│  │ [YouTube Icon] Connect     │    │
│  │        YouTube             │    │
│  └────────────────────────────┘    │
│                                     │
└─────────────────────────────────────┘
```

---

### Feature 1.2 : Dashboard des playlists

**User Story** :
En tant qu'utilisateur, je veux voir toutes mes playlists de tous mes services en un seul endroit.

**Critères d'acceptation** :
- [ ] Affichage de toutes les playlists (Spotify + YouTube)
- [ ] Miniatures des playlists
- [ ] Nom, description, nombre de morceaux
- [ ] Badge indiquant la plateforme d'origine
- [ ] Recherche/filtre par nom
- [ ] Filtre par plateforme
- [ ] Tri par nom, date, nombre de morceaux

**UI/UX** :
```
┌────────────────────────────────────────────────────────┐
│  [Search...] [All ▼] [Sort: Name ▼]  [Refresh]        │
├────────────────────────────────────────────────────────┤
│                                                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐            │
│  │   img    │  │   img    │  │   img    │            │
│  │          │  │          │  │          │            │
│  └──────────┘  └──────────┘  └──────────┘            │
│  Chill Vibes   Summer 2024   Workout                  │
│  [Spotify]     [YouTube]     [Spotify]                │
│  42 tracks     18 tracks     67 tracks                │
│                                                        │
│  ┌──────────┐  ┌──────────┐                           │
│  │   img    │  │   img    │                           │
│  │          │  │          │                           │
│  └──────────┘  └──────────┘                           │
│  Focus         Gaming                                 │
│  [YouTube]     [Spotify]                              │
│  25 tracks     89 tracks                              │
│                                                        │
└────────────────────────────────────────────────────────┘
```

---

### Feature 1.3 : Détail d'une playlist

**User Story** :
En tant qu'utilisateur, je veux voir tous les morceaux d'une playlist avec leurs détails.

**Critères d'acceptation** :
- [ ] Liste complète des morceaux
- [ ] Titre, artiste, album, durée
- [ ] Miniature de l'album
- [ ] Lien vers la plateforme d'origine
- [ ] Lecture du morceau (via iframe ou lien externe)

**UI/UX** :
```
┌────────────────────────────────────────────────────────┐
│  ← Back to Playlists                                   │
├────────────────────────────────────────────────────────┤
│  ┌────────┐  Chill Vibes                               │
│  │  img   │  [Spotify] 42 tracks                       │
│  └────────┘  Created by: You                           │
│                                                        │
│  Description: Perfect for relaxing...                  │
├────────────────────────────────────────────────────────┤
│  #  │  Title           │ Artist      │ Album  │ 🕐     │
│  1  │  Song Name       │ Artist Name │ Album  │ 3:42  │
│  2  │  Another Song    │ Artist 2    │ Album  │ 4:12  │
│  3  │  Third Track     │ Artist 3    │ Album  │ 2:58  │
│  ...                                                   │
└────────────────────────────────────────────────────────┘
```

---

## Phase 2 : Meta-playlists

### Feature 2.1 : Création de meta-playlist

**User Story** :
En tant qu'utilisateur, je veux créer une meta-playlist qui combine des morceaux de différentes plateformes.

**Critères d'acceptation** :
- [ ] Bouton "Create Meta Playlist"
- [ ] Formulaire : nom, description
- [ ] Possibilité d'ajouter des morceaux depuis n'importe quelle source
- [ ] Combinaison de playlists : une playlist de base, puis d'autres ajoutées à la suite
- [ ] Prévisualisation en temps réel
- [ ] Sauvegarde de la meta-playlist

**UI/UX** :
```
┌────────────────────────────────────────────────────────┐
│  Create Meta Playlist                          [Save]  │
├────────────────────────────────────────────────────────┤
│  Name: [Best of All Time___________________]           │
│  Description: [My favorite tracks from...____]         │
│                                                        │
│  Add tracks from:                                      │
│  [Search across all playlists...]                      │
│                                                        │
│  Current tracks (12):                                  │
│  1. Song A [Spotify] [×]                               │
│  2. Song B [YouTube] [×]                               │
│  3. Song C [Spotify] [×]                               │
│  ...                                                   │
└────────────────────────────────────────────────────────┘
```

---

### Feature 2.2 : Gestion des meta-playlists

**User Story** :
En tant qu'utilisateur, je veux modifier et supprimer mes meta-playlists.

**Critères d'acceptation** :
- [ ] Les meta-playlists apparaissent dans le dashboard
- [ ] Badge distinct "[Meta]"
- [ ] Édition : ajouter/retirer des morceaux
- [ ] Réorganiser l'ordre des morceaux (drag & drop)
- [ ] Suppression avec confirmation

---

## Phase 3 : Téléchargement

### Feature 3.1 : Téléchargement de morceaux

**User Story** :
En tant qu'utilisateur, je veux télécharger des morceaux en local.

**Critères d'acceptation** :
- [ ] Bouton "Download" sur chaque morceau
- [ ] Choix du format (mp3, flac, etc.)
- [ ] File d'attente de téléchargement
- [ ] Barre de progression
- [ ] Notifications de fin de téléchargement
- [ ] Stockage organisé (artiste/album/titre.mp3)

**Limitations légales** :
⚠️ **IMPORTANT** : Le téléchargement de morceaux depuis Spotify/YouTube/SoundCloud peut violer les CGU de ces services. Considérations :

1. **Spotify** : Interdit le téléchargement via l'API
2. **YouTube** : Autorisé uniquement pour le contenu dont vous détenez les droits
3. **SoundCloud** : Certains morceaux permettent le téléchargement légal

**Solution recommandée** :
- Pour Spotify : Utiliser l'API Spotify Connect pour lire les morceaux (pas de téléchargement)
- Pour YouTube : Utiliser `youtube-dl` / `yt-dlp` UNIQUEMENT pour :
  - Vos propres uploads
  - Contenu avec licence Creative Commons
  - Contenu explicitement téléchargeable
- Ajouter un disclaimer légal clair

**Alternative plus sûre** :
- Remplacer "téléchargement" par "export de liens" ou "playlist offline" via API officielles

---

## Phase 4 : Synchronisation automatique

### Feature 4.1 : Sync automatique des nouveaux likes

**User Story** :
En tant qu'utilisateur, je veux que mes nouveaux likes soient automatiquement ajoutés à mes playlists.

**Critères d'acceptation** :
- [ ] Configuration : fréquence de sync (1h, 6h, 24h)
- [ ] Sync manuel avec bouton "Sync Now"
- [ ] Détection des nouveaux likes depuis la dernière sync
- [ ] Ajout automatique à une playlist désignée
- [ ] Notifications des nouveaux morceaux découverts
- [ ] Logs de synchronisation visibles

**Architecture** :
```
Cron Job (Node-cron ou BullMQ)
    ↓
Toutes les heures
    ↓
Pour chaque utilisateur :
    ↓
Récupérer liked_tracks depuis API
    ↓
Comparer avec liked_tracks en DB
    ↓
Si nouveaux likes trouvés :
    ↓
Ajouter à la DB
    ↓
Ajouter à la meta-playlist "Auto Likes"
    ↓
Envoyer notification
```

---

### Feature 4.2 : Notifications

**User Story** :
En tant qu'utilisateur, je veux être notifié des nouveaux morceaux synchronisés.

**Critères d'acceptation** :
- [ ] Notification in-app (badge)
- [ ] Email optionnel
- [ ] Liste des nouveaux morceaux
- [ ] Lien direct vers la playlist mise à jour

---

## Features futures (Phase 5+)

### Export de playlists
- Exporter une meta-playlist vers Spotify/YouTube
- Format M3U/CSV

### Statistiques
- Morceaux les plus écoutés
- Artistes favoris
- Genres musicaux

### Recommandations
- Suggestions basées sur les meta-playlists
- Découverte de morceaux similaires

### Partage
- Partager une meta-playlist publiquement
- Collaborer sur une meta-playlist

### Mode offline
- PWA avec service workers
- Cache des playlists pour consultation hors ligne
