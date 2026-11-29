# Playlist Finder - Vue d'ensemble

## Description du projet

Application web permettant de centraliser et gérer toutes vos playlists depuis plusieurs plateformes de streaming musical (Spotify, YouTube, SoundCloud).

## Objectifs principaux

1. **Agrégation de playlists** : Récupérer et afficher toutes les playlists depuis Spotify, YouTube et SoundCloud
2. **Meta-playlists** : Créer des playlists personnalisées qui regroupent des morceaux provenant de différentes plateformes
3. **Téléchargement** : Permettre le téléchargement local des morceaux
4. **Synchronisation automatique** : Synchroniser automatiquement les nouveaux likes/favoris de chaque plateforme

## Priorités de développement

### Phase 1 (MVP)
- Authentification OAuth pour Spotify et YouTube
- Import de playlists SoundCloud par URL (via soundcloud-core)
- Récupération et affichage de toutes les playlists des 3 plateformes
- Création et gestion de meta-playlists
- Interface simple et fonctionnelle

### Phase 2
- OAuth SoundCloud (si accès API officielle obtenu)
- Synchronisation automatique des likes

### Phase 3
- Téléchargement de morceaux (solutions légales)
- Export de playlists (M3U, etc.)
- Conversion de formats si nécessaire

### Phase 4
- Synchronisation automatique avancée (webhooks ou polling)
- Notifications de nouveaux likes
- Analytics et statistiques

## Stack technique retenue

- **Frontend** : Next.js (sécurité, SSR pour OAuth, performance)
- **Backend** : Node.js avec Express
- **Base de données** : SQLite (simple pour démarrer, migration facile vers PostgreSQL si nécessaire)
- **Authentification** :
  - OAuth 2.0 pour Spotify et YouTube
  - Import par URL pour SoundCloud (soundcloud-core + Widget API fallback)

## Principes de conception

- **Sécurité first** : Stockage sécurisé des tokens, chiffrement des données sensibles
- **Efficacité** : Cache des données API, minimisation des appels
- **Évolutivité** : Architecture modulaire permettant d'ajouter d'autres plateformes
- **Flexibilité** : Approche hybride pour SoundCloud (unofficial + official fallback)

## Spécificités SoundCloud

L'API publique SoundCloud ayant été fermée en 2021, nous utilisons une approche hybride :

**Méthode primaire** : `soundcloud-core` (npm package)
- Accès via API non-officielle v2
- Auto-extraction du client_id
- Accès complet aux playlists publiques
- ⚠️ Violation potentielle des ToS

**Méthode de fallback** : Widget/oEmbed API (officiel)
- 100% légal et conforme aux ToS
- Extraction des tracks via Widget API JavaScript
- Plus complexe mais stable

Cette approche garantit :
- ✅ Fonctionnalité immédiate pour le MVP
- ✅ Fallback légal en cas d'échec
- ✅ Migration facile vers API officielle si accès obtenu
