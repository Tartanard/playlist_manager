# Sprint 16 : synchronisation automatique

Les playlists Spotify et SoundCloud se rafraîchissent seules, et un set peut suivre ses playlists sources :
leurs nouveaux morceaux y arrivent sans clic. Plan d'origine : `docs/14-migration-raspberry.md` §6.

## Règles (retenues le 2026-12-07)

- **Suivi set par set** : un interrupteur « Follow the source playlists » sur chaque set ; un set préparé à la
  main ne change jamais tout seul. Désactivé par défaut.
- **Nouveaux morceaux** d'une source suivie : ajoutés à la fin du set, dans l'ordre de la source, sans doublon
  (même règle qu'à l'ajout d'une playlist, Sprint 8 bis).
- **Morceau retiré d'une source** : gardé dans le set, marqué « No longer in the source » ; on le retire à la main.
- **Morceau retiré du set à la main** : jamais remis par la synchronisation, même s'il est toujours dans la source.
- **Hors sprint** : le téléchargement YouTube automatique des nouveaux morceaux (un sprint plus tard : nombre
  maximal par heure, espace disque). « Download from YouTube » du Sprint 15 reste au clic.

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

- [ ] Table `meta_playlist_sources` + instantané des morceaux ; remplie par `create` et `addSources`
- [ ] Colonne « suivi » sur les sets ; `PATCH /meta-playlists/:id` accepte `followSources`
- [ ] Retirer une source d'un set (sans toucher à ses morceaux)
- [ ] Mise à jour d'un set suivi : ajout des nouveaux morceaux, morceaux retirés marqués ; source illisible
  (Spotify non possédée, SoundCloud en erreur) ignorée jusqu'à la fois suivante, sans rien retirer
- [ ] Minuteur dans le processus du backend : `SYNC_EVERY_MINUTES` (vide = désactivé), utilisateurs l'un après
  l'autre ; Spotify (`syncUserPlaylists`, `snapshot_id`) puis SoundCloud (`soundcloudLibrary.reload`), puis les
  sets suivis. Pas de synchronisation en double avec un clic (`syncInFlight`)
- [ ] Jeton Spotify révoqué : synchronisation arrêtée pour ce compte jusqu'à la reconnexion, état visible ;
  erreur SoundCloud : réessai à l'heure suivante seulement
- [ ] Bilan de la dernière synchronisation par compte (date, playlists changées, morceaux ajoutés, sources en
  erreur), en mémoire ; journaux
- [ ] Route BFF et messages d'erreur (`lib/errors.ts`)

## Frontend

- [ ] Page d'un set : interrupteur « Follow the source playlists », liste des sources (retrait possible),
  date de la dernière mise à jour
- [ ] Marque « No longer in the source » sur un morceau (page du set et éditeur)
- [ ] Bilan de la dernière synchronisation automatique (page « Sources » ou tableau de bord), compte Spotify à
  reconnecter signalé

## Documentation

- [ ] `docs/03-database-schema.md`, `docs/13-api.yaml`, `docs/11-guide-utilisateur.md`
- [ ] `.env.example` (`SYNC_EVERY_MINUTES`), `docs/14-migration-raspberry.md` §6 à jour

## Tests

- [ ] Nouveaux morceaux ajoutés à la fin, dans l'ordre, sans doublon ; Spotify + SoundCloud mélangés
- [ ] Morceau retiré de la source : gardé et marqué ; morceau retiré à la main : jamais remis
- [ ] Set non suivi : inchangé ; source illisible : rien de retiré, les autres sources mises à jour
- [ ] Minuteur (horloge simulée) : comptes l'un après l'autre, pas de synchronisation en double, jeton révoqué
- [ ] Parcours E2E : suivre un set, ajouter un morceau à la source (faux Spotify), « Refresh », le morceau arrive
- [ ] `./quick_start.sh test` et `e2e`
- [ ] Essai réel : ajouter un son à une vraie playlist Spotify, attendre le minuteur, le voir dans le set
