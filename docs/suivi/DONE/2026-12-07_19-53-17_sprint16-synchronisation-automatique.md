# Sprint 16 : synchronisation automatique

Les playlists Spotify et SoundCloud se rafraîchissent seules, et un set peut suivre ses playlists sources :
leurs nouveaux morceaux y arrivent sans clic. Plan d'origine : `docs/14-migration-raspberry.md` §6.

## Règles (retenues le 2026-12-07)

- **Suivi set par set** : un interrupteur « Follow the source playlists » sur chaque set ; un set préparé à la
  main ne change jamais tout seul. Désactivé par défaut au départ ; activé par défaut pour les nouveaux sets
  depuis le 2026-12-07 (après l'essai réel), on le décoche pour figer un set.
- **Nouveaux morceaux** d'une source suivie : ajoutés à la fin du set, dans l'ordre de la source, sans doublon
  (même règle qu'à l'ajout d'une playlist, Sprint 8 bis).
- **Morceau retiré d'une source** : gardé dans le set, marqué « No longer in the source » ; on le retire à la main.
- **Morceau retiré du set à la main** : jamais remis par la synchronisation, même s'il est toujours dans la source.
- **Téléchargement YouTube** : d'abord prévu hors sprint, finalement ajouté en cours de sprint : après chaque
  synchronisation, les sets suivis téléchargent leurs morceaux sans fichier. Les garde-fous (nombre maximal par
  heure, espace disque) sont reportés au backlog.

## Conception

- Aujourd'hui un set est une copie et **ne garde pas ses sources**. Nouvelle table `meta_playlist_sources`
  (set, plateforme, id de la playlist source, ordre, date d'ajout), remplie à la création et par « Add a playlist ».
- Instantané des morceaux de chaque source à la dernière synchronisation (identifiants seulement, SoundCloud
  compris, comme `meta_playlist_tracks`) :
  - nouveaux = morceaux de la source − instantané : ajoutés au set
  - retirés = instantané − morceaux de la source : marqués s'ils sont encore dans le set et dans aucune autre
    source suivie
  - un morceau retiré du set à la main reste dans l'instantané : il n'est donc pas remis
- Les sets créés avant ce sprint n'ont pas de sources connues : y refaire « Add a playlist » les enregistre
  (les morceaux déjà présents sont ignorés). L'interface le dit quand le suivi est activé sans source.
- Mise à jour des sets suivis **après chaque synchronisation**, au clic sur « Refresh » comme par le minuteur.

## Backend

- [x] Table `meta_playlist_sources` + instantané des morceaux ; remplie par `create` et `addSources`
- [x] Colonne « suivi » sur les sets ; `PATCH /meta-playlists/:id` accepte `followSources`
- [x] Retirer une source d'un set (sans toucher à ses morceaux)
- [x] Mise à jour d'un set suivi : ajout des nouveaux morceaux, morceaux retirés marqués ; source illisible
  (Spotify non possédée, SoundCloud en erreur) ignorée jusqu'à la fois suivante, sans rien retirer
- [x] Minuteur dans le processus du backend : `SYNC_EVERY_MINUTES` (vide = désactivé), utilisateurs l'un après
  l'autre ; Spotify (`syncUserPlaylists`, `snapshot_id`) puis SoundCloud (`soundcloudLibrary.reload`), puis les
  sets suivis. Pas de synchronisation en double avec un clic (`syncInFlight`)
- [x] Jeton Spotify révoqué : synchronisation arrêtée pour ce compte jusqu'à la reconnexion, état visible ;
  erreur SoundCloud : réessai à l'heure suivante seulement
- [x] Bilan de la dernière synchronisation par compte (date, playlists changées, morceaux ajoutés, sources en
  erreur), en mémoire ; journaux
- [x] Route BFF et messages d'erreur (`lib/errors.ts`)

## Frontend

- [x] Page d'un set : interrupteur « Follow the source playlists », liste des sources (retrait possible),
  date de la dernière mise à jour
- [x] Marque « No longer in the source » sur un morceau (page du set et éditeur)
- [x] Bilan de la dernière synchronisation automatique (page « Sources » ou tableau de bord), compte Spotify à
  reconnecter signalé

## Documentation

- [x] `docs/03-database-schema.md`, `docs/13-api.yaml`, `docs/11-guide-utilisateur.md`
- [x] `.env.example` (`SYNC_EVERY_MINUTES`), `docs/14-migration-raspberry.md` §6 à jour

## Tests

- [x] Nouveaux morceaux ajoutés à la fin, dans l'ordre, sans doublon ; Spotify + SoundCloud mélangés
- [x] Morceau retiré de la source : gardé et marqué ; morceau retiré à la main : jamais remis
- [x] Set non suivi : inchangé ; source illisible : rien de retiré, les autres sources mises à jour
- [x] Minuteur (horloge simulée) : comptes l'un après l'autre, pas de synchronisation en double, jeton révoqué
- [x] Parcours E2E : suivre un set, ajouter un morceau à la source (faux Spotify), « Refresh », le morceau arrive
- [x] `./quick_start.sh test` et `e2e`
- [x] Essai réel : ajouter un son à une vraie playlist Spotify, attendre le minuteur, le voir dans le set

## Bilan (2026-12-07)

- Backend : `setFollowService.js` (mise à jour d'un set suivi), `syncScheduler.js` (minuteur, bilan en mémoire),
  route `GET /api/sync` ; `PATCH /api/meta-playlists/:id` et `DELETE /api/meta-playlists/:id/sources/:platform/:id`
- Les sets suivis sont aussi mis à jour au clic sur « Refresh Spotify » / « Refresh SoundCloud », au démarrage
  (après la relecture de SoundCloud) et dès qu'on coche « Follow the source playlists »
- Le premier passage du minuteur a lieu un intervalle après le démarrage ; `SYNC_EVERY_MINUTES` vaut 5 au minimum
- Tests : 371 backend (30 nouveaux), 22 E2E (2 nouveaux ; le backend E2E a maintenant un faux Spotify, avec un
  port de contrôle 4101 pour changer une playlist)
- Migration vérifiée sur une copie de la vraie base : les 2 sets existants n'ont pas de source connue, refaire
  « Add a playlist » pour les suivre
- Ajout : bouton « Refresh now » (`POST /api/sync`, ce compte seulement, en arrière-plan) et compte à rebours
  jusqu'au prochain passage dans le panneau « Automatic sync » ; 375 tests backend, 23 E2E
- Ajout : après chaque refresh (Spotify, SoundCloud, minuteur, « Refresh now »), les sets suivis lancent
  « Download from YouTube » pour leurs morceaux sans fichier (`setRefreshService.js`, une file par compte, un set
  à la fois ; les morceaux déjà « skipped » ne sont pas recherchés à nouveau)
- Ajout : bouton « Refresh » sur la page d'un set (`POST /api/meta-playlists/:id/refresh`) : relit ses
  sources, prend leurs nouveaux morceaux s'il les suit, télécharge les morceaux sans fichier ; le panneau
  YouTube indique quand le set attend dans la file. `RATE_LIMIT_API` relevé pour l'E2E ; 383 tests backend, 24 E2E
- Essai réel (2026-12-07) : set « test » suivant 2 vraies playlists Spotify ; 4 sons ajoutés aux sources sont
  arrivés à la fin du set (19:21 à 19:53 UTC), dans l'ordre, sans doublon. `SYNC_EVERY_MINUTES=5` dans `backend/.env`
- Après l'essai réel : un nouveau set suit ses sources par défaut (on décoche pour le figer) ; les sets d'avant
  gardent leur réglage. La fixture E2E supprime les sets créés par chaque test ; 384 tests backend, 24 E2E
