# Sprint 15 : morceaux d'un set retrouvés et téléchargés sur YouTube

Pour chaque morceau Spotify ou SoundCloud d'un set : trouver la vidéo YouTube du même son et la télécharger,
sans intervention. Le fichier est lié au morceau (le morceau reste dans le set, marqué « Downloaded »).
Choix de la personne qui utilise l'app (2026-12-07) : tout automatique ; fichier lié au morceau.

- [x] Recherche YouTube par yt-dlp (`ytsearch`, sans API ni OAuth Google), avec délai maximal
- [x] Choix du résultat : durée proche de celle du morceau, versions différentes écartées (live, cover,
  remix…) sauf si le titre d'origine les nomme, mots du titre présents ; sinon morceau ignoré avec la raison
  et le résultat le plus proche
- [x] Téléchargement par la file existante, un morceau à la fois ; annulation
- [x] Lien morceau → fichier (empreinte du Sprint 14) et vidéo YouTube, gardé en base
- [x] Page d'un set : bouton « Download from YouTube », progression, bilan (trouvés, ignorés, échecs),
  marqueur « Downloaded » avec le lien YouTube ; un morceau déjà lié n'est pas retéléchargé
- [x] Documentation : `docs/03-database-schema.md`, `docs/13-api.yaml` et `docs/11-guide-utilisateur.md`
- [x] Tests (`./quick_start.sh test` et `e2e`)
- [x] Essai réel avec un set Spotify (validé le 2026-12-07)

Rappel : télécharger depuis YouTube n'est permis que pour ses propres contenus, des contenus sous licence libre,
ou dans le cadre que la loi autorise (voir le guide utilisateur).

## Réalisation (2026-12-07)

- Recherche : `ytdlp.search` (`ytsearch5:<artiste> <titre>`, `--flat-playlist`, 60 s au plus). Le titre perd
  « Remastered », « (feat. …) » ; un remix ou un edit reste dans la recherche.
- Choix : `youtubeMatch.choose` (règles dans `docs/13-api.yaml`). Vérifié en réel : « One More Time » → Official
  Audio (321 s pour 320 s) ; « Get Lucky - Radio Edit » → la version Radio Edit (248 s).
- Déroulé : `youtubeRunService`, en mémoire, un par compte ; yt-dlp absent arrête tout de suite. Fichier lié par
  son empreinte (Sprint 14) dans `track_files`, avec l'id de la vidéo.
- Page du set : panneau « YouTube » (format, progression, Cancel, bilan, « Skipped or failed » avec le résultat
  le plus proche) ; marques « Downloaded » (lien vers la vidéo) et « File gone », aussi dans l'éditeur.

Tests : 14 tests du choix, 11 tests du déroulé (faux yt-dlp : recherche, échecs, annulation), 1 parcours E2E.
