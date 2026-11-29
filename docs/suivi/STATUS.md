# État du projet

**Dernière mise à jour** : 2026-11-29

| Sprint | Sujet | État | Détail |
|--------|-------|------|--------|
| 1 | Infrastructure | ✅ Terminé | [rapport](DONE/2026-11-28_16-25-53_sprint1-infrastructure.md) |
| 2 | Authentification Spotify | ✅ Validé avec un vrai compte | [rapport](DONE/2026-11-28_16-42-39_sprint2-spotify-auth.md), [validation](DONE/2026-11-28_17-04-34_sprint2-spotify-validation.md) |
| 3 | Playlists Spotify | ✅ Terminé | [rapport](DONE/2026-11-28_17-15-43_sprint3-spotify-playlists.md) |
| 4 | Détail et recherche | ✅ Terminé | [rapport](DONE/2026-11-28_17-48-08_sprint4-detail-search.md) |
| 5-6 | SoundCloud | ✅ Terminé (YouTube ⏸️) | [rapport](DONE/2026-11-28_18-07-01_sprint5-soundcloud.md) |
| 7 | Meta-playlists : création | ✅ Validé avec un vrai compte | [rapport](DONE/2026-11-28_18-07-01_sprint7-meta-playlists.md) |
| 8 | Meta-playlists : gestion | ✅ Validé avec un vrai compte | [rapport](DONE/2026-11-28_22-50-29_sprint8-meta-playlists-gestion.md) |
| 8 bis | Meta-playlists à partir de playlists | ✅ Validé avec un vrai compte | [rapport](DONE/2026-11-28_22-53-11_sprint8bis-meta-playlists-combinaison.md) |
| 9 | Polish, UX, tests frontend | 🧪 Codé, essai réel à faire | [suivi](TODO/2026-11-29_00-00-00_sprint9-polish-ux.md) |
| 10 | Déploiement en local | 🧪 Docker à essayer | [suivi](TODO/2026-11-29_00-00-01_sprint10-deploiement-local.md) |

## Prochaines étapes

1. Essayer `./quick_start.sh prod` avec le vrai compte (Sprint 9)
2. Installer Docker Compose et essayer les conteneurs (Sprint 10)

## Limites connues

- Spotify (Development Mode) ne donne le contenu que des playlists possédées ou collaboratives ; les autres
  sont affichées « Tracks not accessible »
- SoundCloud passe par un accès non officiel ; le contenu reste en mémoire
