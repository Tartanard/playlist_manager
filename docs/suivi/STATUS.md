# État du projet

**Dernière mise à jour** : 2026-12-22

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
| 9 | Polish, UX, tests frontend | ✅ Validé avec un vrai compte | [rapport](DONE/2026-11-29_00-00-00_sprint9-polish-ux.md) |
| 10 | Déploiement en local | ⏸️ Docker reporté au backlog | [suivi](DONE/2026-11-29_00-00-01_sprint10-deploiement-local.md) |
| 11 | UI/UX DJ : style et structure | ✅ Validé avec un vrai compte | [suivi](DONE/2026-11-29_12-00-00_sprint11-style-structure.md) |
| 12 | Téléchargement audio (yt-dlp) | ✅ Essai réel fait, revue faite au Sprint 13 | [suivi](DONE/2026-11-29_13-22-26_sprint12-telechargement.md) |
| 13 | Lecteur audio | ✅ Essai réel fait | [suivi](DONE/2026-11-29_21-44-18_sprint13-lecteur-audio.md) |
| 14 | Sons téléchargés dans les sets | ✅ Essai réel fait | [suivi](DONE/2026-11-29_21-47-04_sprint14-sons-telecharges-dans-les-sets.md) |
| 15 | Morceaux d'un set retrouvés et téléchargés sur YouTube | ✅ Essai réel fait | [suivi](DONE/2026-12-07_12-00-00_sprint15-youtube-auto.md) |
| 16 | Synchronisation automatique, sets qui suivent leurs sources | ✅ Essai réel fait | [suivi](DONE/2026-12-07_19-53-17_sprint16-synchronisation-automatique.md) |

Hors sprint (2026-12-07) : noms des téléchargements sans suffixe d'id, docs rangées (voir le backlog).

Hors sprint (2026-12-22) : compte YouTube Premium facultatif (audio à 256 kb/s), qualité reçue affichée sur
chaque téléchargement. Reste l'essai réel avec un compte Premium.
Fusionnés le même jour : améliorations du design, et application Windows ([doc](../15-application-windows.md),
voir sa fiche dans `TODO/`).

## Prochaines étapes

1. Sprint 17 : bibliothèque de sons et annotations
2. Sprint 18 : BPM et tonalité automatiques
3. Sprint 19 : préparation des sets

## Limites connues

- Spotify (Development Mode) ne donne le contenu que des playlists possédées ou collaboratives ; les autres
  sont affichées « Tracks not accessible »
- SoundCloud passe par un accès non officiel ; le contenu reste en mémoire
