# PLAN - Documentation du projet Playlist Finder

Bienvenue dans la documentation complète du projet Playlist Finder.

## Structure de la documentation

1. **[01-overview.md](./01-overview.md)**
   - Description générale du projet
   - Objectifs et priorités
   - Stack technique retenue
   - Principes de conception

2. **[02-architecture.md](./02-architecture.md)**
   - Architecture globale (diagrammes)
   - Structure des répertoires
   - Communication Frontend-Backend
   - Flux de données

3. **[03-database-schema.md](./03-database-schema.md)**
   - Schéma complet SQLite
   - Tables et relations
   - Vues et indexes
   - Stratégie de cache

4. **[04-api-integrations.md](./04-api-integrations.md)**
   - Spotify API (configuration, endpoints, rate limits)
   - YouTube Data API v3
   - SoundCloud API (soundcloud-core + Widget/oEmbed fallback)
   - Stratégie de gestion des APIs

5. **[05-authentication.md](./05-authentication.md)**
   - Flux OAuth 2.0 pour chaque plateforme
   - Stockage sécurisé des tokens (chiffrement AES-256-GCM)
   - Gestion de session avec NextAuth.js
   - Rafraîchissement automatique des tokens
   - Sécurité (CSRF, rate limiting, HTTPS)

6. **[06-features.md](./06-features.md)**
   - Fonctionnalités détaillées par phase
   - User stories et critères d'acceptation
   - Mockups UI/UX
   - Limitations légales (téléchargement)

7. **[07-roadmap.md](./07-roadmap.md)**
   - Planning détaillé sur 10 sprints
   - Timeline résumée
   - Backlog post-MVP

8. **[08-soundcloud-integration.md](./08-soundcloud-integration.md)** ⭐ NOUVEAU
   - Guide complet d'implémentation SoundCloud
   - Service Backend avec stratégie hybride
   - Routes API et exemples de code
   - Intégration Frontend (Widget API)
   - Tests et déploiement

9. **[09-quick-start-soundcloud.md](./09-quick-start-soundcloud.md)** ⭐ NOUVEAU
   - Démarrage rapide SoundCloud (< 10 min)
   - Configuration minimale
   - Tests basiques

10. **[10-testing-strategy.md](./10-testing-strategy.md)** 🧪 NOUVEAU
   - Stratégie complète de tests
   - Tests unitaires, intégration, E2E
   - Configuration Jest + Playwright
   - Tests de performance
   - CI/CD et métriques de qualité

## Points importants

### ✅ SoundCloud dans le MVP
L'API publique SoundCloud est fermée depuis 2021, **mais nous avons trouvé une solution !** Pour le MVP, nous utilisons une **approche hybride** :
- **Méthode primaire** : `soundcloud-core` (npm package, maintenu en 2026)
- **Fallback légal** : Widget/oEmbed API (officiel)
- SoundCloud est maintenant inclus dès le **Sprint 5-6** du MVP

### ⚠️ Téléchargement
Le téléchargement de morceaux peut violer les CGU des plateformes. Des alternatives légales sont proposées dans `06-features.md`.

### 🔐 Sécurité
- Chiffrement AES-256-GCM pour les tokens
- OAuth 2.0 avec PKCE (Spotify)
- Variables d'environnement obligatoires
- HTTPS en production

## Prochaines étapes

Consultez `07-roadmap.md` pour le planning détaillé.

**Sprint 1 (Semaine 1)** : Setup infrastructure Backend + Frontend

Bon développement ! 🚀
