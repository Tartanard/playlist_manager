# Documentation du projet Playlist Finder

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
   - Planning détaillé des sprints 1 à 19 (MVP puis phase DJ)
   - Timeline résumée
   - Backlog post-MVP

8. **[10-testing-strategy.md](./10-testing-strategy.md)**
   - Stratégie complète de tests
   - Tests unitaires, intégration, E2E
   - Configuration Jest + Playwright
   - Tests de performance
   - CI/CD et métriques de qualité

9. **[11-guide-utilisateur.md](./11-guide-utilisateur.md)** : utiliser l'application
10. **[12-deploiement.md](./12-deploiement.md)** : déploiement en local, sauvegarde
11. **[13-api.yaml](./13-api.yaml)** : API du backend (OpenAPI)
12. **[14-migration-raspberry.md](./14-migration-raspberry.md)** : étude de migration vers un Raspberry Pi, synchronisation horaire
13. **[15-application-windows.md](./15-application-windows.md)** : application Windows (.exe) avec Electron, construction et limites

## Suivi et archive

- [suivi/](./suivi/STATUS.md) : état d'avancement, TODO, DONE, [backlog](./suivi/backlog.md)
- [archive/](./archive/) : documents périmés, gardés pour l'historique :
  [08-soundcloud-integration.md](./archive/08-soundcloud-integration.md) et
  [09-quick-start-soundcloud.md](./archive/09-quick-start-soundcloud.md) (guides SoundCloud d'origine),
  [CHANGELOG.md](./archive/CHANGELOG.md) (ancien changelog de la documentation)

## Points importants

### SoundCloud
Accès non officiel via `soundcloud-core`, repli oEmbed. Seuls les liens sont en base, le contenu reste en mémoire
(voir `04-api-integrations.md`).

### ⚠️ Téléchargement
Le téléchargement de morceaux peut violer les CGU des plateformes. Des alternatives légales sont proposées dans `06-features.md`.

### 🔐 Sécurité
- Chiffrement AES-256-GCM pour les tokens
- OAuth 2.0 avec PKCE (Spotify)
- Variables d'environnement obligatoires
- HTTPS en production

## Prochaines étapes

Voir [suivi/STATUS.md](./suivi/STATUS.md) et `07-roadmap.md`.
