# Changelog - Documentation PLAN

## [SoundCloud sans stockage] - 2026-11-28

### 🔄 Modifié
- `03` : table `soundcloud_sources` · `04` : likes et playlists d'un profil, contenu en mémoire
- `07` : Sprints 5-6 alignés sur le code, YouTube mis de côté, contrainte pour le Sprint 7
- `05` : variables SoundCloud non utilisées · `08`, `09` : marqués périmés

---

## [Ajout Banc de Test] - 2026-11-28

### ✅ Ajouté

#### Nouveau fichier : `10-testing-strategy.md` 🧪
- Stratégie complète de tests (pyramide 80-15-5)
- Configuration Jest pour Backend et Frontend
- Tests unitaires complets (Services, Utils)
- Tests d'intégration (Routes API, DB)
- Tests E2E avec Playwright
- Tests de performance (Lighthouse, autocannon)
- Configuration CI/CD (GitHub Actions)
- Scripts NPM pour tous types de tests
- Checklist de tests par Sprint
- Métriques de qualité et objectifs de couverture

### 🔄 Modifié

#### `README.md`
- Ajout section 10 (Testing Strategy) dans table des matières

---

## [Mise à jour SoundCloud MVP] - 2026-11-28

### ✅ Ajouté

#### Nouveau fichier : `08-soundcloud-integration.md`
- Guide complet d'implémentation SoundCloud
- Service Backend avec stratégie hybride (soundcloud-core + Widget API)
- Routes API détaillées avec exemples de code
- Intégration Frontend (Widget API helper)
- Configuration et variables d'environnement
- Tests et déploiement
- Migration future vers API officielle

#### Nouveau fichier : `09-quick-start-soundcloud.md`
- Guide rapide de démarrage (< 10 minutes)
- Configuration minimale
- Exemples de code backend/frontend
- Tests avec curl/Postman
- Dépannage

### 🔄 Modifié

#### `01-overview.md`
- **Phase 1 (MVP)** : Ajout de SoundCloud via import par URL
- **Stack technique** : Précision sur l'authentification SoundCloud (import par URL)
- **Nouvelle section** : "Spécificités SoundCloud" expliquant l'approche hybride
- Réorganisation des phases de développement

#### `04-api-integrations.md`
- **Section SoundCloud complètement réécrite** :
  - ❌ Ancienne recommandation : "Exclure SoundCloud du MVP"
  - ✅ Nouvelle approche : Intégration via soundcloud-core + Widget API fallback
  - Ajout de code d'exemple complet
  - Configuration du service hybride
  - Endpoints à implémenter
  - Rate limits et considérations légales
  - Guide de migration vers API officielle

#### `07-roadmap.md`
- **Sprint 5** : Renommé "Auth YouTube + SoundCloud Setup"
  - Ajout de 6 tâches SoundCloud backend
  - Ajout de 2 tâches SoundCloud frontend
  - Ajout de 2 tests SoundCloud

- **Sprint 6** : Renommé "Playlists YouTube + SoundCloud"
  - Ajout de 4 tâches SoundCloud backend
  - Mise à jour frontend pour 3 plateformes
  - Ajout de 3 tests SoundCloud

- **Timeline résumée** :
  - Sprint 5 : "Auth YouTube + SoundCloud setup"
  - Sprint 6 : "**3 plateformes fonctionnelles**"
  - Note ajoutée : SoundCloud inclus dans le MVP

- **Backlog Phase 2** :
  - Ajout section "SoundCloud Avancé" (migration API officielle, OAuth, sync likes)
  - Ajout sync likes SoundCloud dans synchronisation

#### `03-database-schema.md`
- **Table `oauth_tokens`** : Note précisant que SoundCloud n'utilise pas OAuth dans le MVP
- **Table `tracks`** :
  - Documentation des valeurs possibles pour `platform` (spotify, youtube, soundcloud)
  - Note sur les champs NULL pour YouTube/SoundCloud
  - Précision sur ISRC (Spotify uniquement)

#### `README.md`
- Ajout de la section 8 (08-soundcloud-integration.md) dans la table des matières
- **Section "Points importants"** :
  - ❌ Ancienne : "Exclure SoundCloud temporairement"
  - ✅ Nouvelle : "SoundCloud dans le MVP" avec explication de l'approche hybride

### 📊 Résumé des changements

| Fichier | Type | Description |
|---------|------|-------------|
| `08-soundcloud-integration.md` | ➕ Nouveau | Guide complet implémentation |
| `09-quick-start-soundcloud.md` | ➕ Nouveau | Quick start (< 10 min) |
| `01-overview.md` | 🔄 Modifié | SoundCloud dans MVP, phases réorganisées |
| `04-api-integrations.md` | 🔄 Modifié | Section SoundCloud réécrite (200+ lignes) |
| `07-roadmap.md` | 🔄 Modifié | Sprints 5-6 mis à jour, timeline ajustée |
| `03-database-schema.md` | 🔄 Modifié | Notes sur platform et SoundCloud |
| `README.md` | 🔄 Modifié | Table des matières + points importants |

### 🎯 Impact sur le projet

**Avant la mise à jour** :
- MVP avec 2 plateformes (Spotify + YouTube)
- SoundCloud en Phase 2 (incertitude sur accès API)

**Après la mise à jour** :
- MVP avec 3 plateformes (Spotify + YouTube + SoundCloud)
- Approche hybride avec fallback légal
- Prêt pour implémentation dès Sprint 5

### 🔧 Dépendances NPM ajoutées

```json
{
  "soundcloud-core": "^2.0.0"
}
```

### 📝 Variables d'environnement ajoutées

```env
SOUNDCLOUD_OFFICIAL_ONLY=false
SOUNDCLOUD_CACHE_TTL=900
```

### 🧪 Tests à implémenter

- [ ] Import playlist SoundCloud via soundcloud-core
- [ ] Fallback vers Widget API si échec
- [ ] Cache SoundCloud (TTL 15 min)
- [ ] Import via unofficial API
- [ ] Import via Widget API

### ⚖️ Considérations légales

**Approche primaire (soundcloud-core)** :
- ⚠️ Violation potentielle des ToS SoundCloud
- ✅ Maintenu activement (Sept 2026)
- ✅ Fallback légal disponible

**Approche fallback (Widget/oEmbed)** :
- ✅ 100% légal, conforme aux ToS
- ✅ APIs officielles stables
- ❌ Plus complexe à implémenter

**Recommandation** : Pour usage commercial, envisager `SOUNDCLOUD_OFFICIAL_ONLY=true`

---

## Notes pour l'implémentation

1. **Commencer par le Quick Start** (`09-quick-start-soundcloud.md`)
2. **Implémenter le service complet** (voir `08-soundcloud-integration.md`)
3. **Tester avec plusieurs playlists** (publiques SoundCloud)
4. **Implémenter le fallback Widget API** pour la conformité légale
5. **Ajouter rate limiting** (10 req/min recommandé)

---

**Date de mise à jour** : 28 novembre 2026
**Auteur** : Documentation générée via recherche approfondie des solutions SoundCloud 2026
**Version** : 1.1.0 (SoundCloud MVP Integration)
