# Backlog (points mineurs, hors sprint)

## Reporté
- [x] Rate limiting sur `/api/auth` et sur l'ajout de liens SoundCloud (Sprint 9)
- [ ] Surveiller : `[BFF] Spotify callback rejected: 502 {}` (vu une fois au Sprint 2)

## Revue de code du Sprint 4 (rien de bloquant)
- [ ] Refresh de la page détail : enregistre l'ancien `snapshot_id`, la sync suivante re-télécharge la playlist une fois (antérieur au Sprint 4)
- [ ] Type du callback BFF : `email` peut être `null` (typé `string`)
- [ ] Cartes du dashboard : l'infobulle « Tracks not accessible » ne s'affiche plus (carte entièrement cliquable)
- [ ] Règles d'accents dupliquées : `backend/src/utils/text.js` et `frontend/lib/text.ts` (à garder identiques)
- [x] Parcours E2E Playwright (Sprint 9)
- [ ] Pas de tests unitaires frontend

## Sprints 9 et 10
- [ ] Docker (Sprint 10, reporté le 2026-11-29) : essayer la connexion avec le vrai compte ; conteneurs construits et essayés le 2026-12-21
  (prérequis dans `docs/12-deploiement.md`). Fichiers revus le 2026-12-21 : seul `.env` avec les clés Spotify est à écrire,
  les secrets sont créés au premier démarrage
- [ ] Docker : publier les images (GitHub Container Registry) pour éviter la construction chez chacun
- [ ] Mise en ligne : HTTPS, hébergeur, sauvegarde hors machine, monitoring
- [ ] Images Docker : le frontend et le backend ne redémarrent pas sur un healthcheck en échec

## Téléchargement (Sprint 12)
- [x] Revue de code et de sécurité (faite au Sprint 13)
- [x] Docker : ajouter yt-dlp et ffmpeg, monter le dossier de destination (2026-12-21, essayé)
- [x] Compte YouTube Premium facultatif pour l'audio à 256 kb/s (`YTDLP_COOKIES_FILE`), 2026-12-22 ; format opus écarté :
  Rekordbox ne le lit pas
- [ ] Essai réel du 256 kb/s avec un vrai compte Premium
- [ ] Vidéos privées (cookies du navigateur) : à essayer avec `YTDLP_COOKIES_FILE`
- [ ] Historique des téléchargements conservé après redémarrage (liens et erreurs)
- [x] Fichiers du dossier affichés après un redémarrage (bug corrigé le 2026-11-29)
- [ ] Liste des fichiers relue à chaque poll (1 s) : à revoir si le dossier devient gros

## Revue de code du téléchargement (Sprint 13, points mineurs)
- [ ] Les dossiers `.incomplete/<id>` restent après un arrêt brutal ; `SIGUSR2` (nodemon) n'est pas géré
- [ ] Après annulation d'une playlist, un fichier terminé pourrait manquer jusqu'au rechargement (bien moins
  probable depuis qu'il n'y a plus de copie)
- [x] La carte d'une playlist prend le titre de la dernière vidéo (elle prend celui de la playlist depuis le 2026-12-07)
- [ ] Champ du lien limité à 500 caractères (le backend en accepte 2048)
- [ ] Barre latérale : nom et nombre de morceaux d'un set périmés après modification
- [ ] Barre latérale sur téléphone : le menu se rouvre au retour sur la page

## Sprint 14
- [x] Test backend instable « shutdown leaves no process and no temporary file » : à l'arrêt, si le délai de
  grâce expirait, le dossier `.incomplete` vide restait (corrigé dans `downloadService.shutdown`)
- [ ] Lire un fichier local depuis la page d'un set
- [ ] Barre latérale : un set créé depuis « Downloads » n'y apparaît qu'au changement de page

## Sprint 15
- [ ] Choisir à la main parmi les résultats YouTube d'un morceau ignoré (aujourd'hui : coller le lien sur « Downloads »)
- [ ] Un fichier collé à la main sur « Downloads » n'est pas lié au morceau du set
- [ ] Historique des déroulés YouTube conservé après redémarrage

## Hors sprint (2026-12-07)
- [x] Noms des téléchargements sans le suffixe ` [<id YouTube>]` : `<titre>.m4a`, `<titre> (2).m4a` pour une autre
  vidéo du même titre ; l'id est noté dans `local_files.video_id`. Anciens fichiers renommés avec
  `backend/scripts/rename-downloads.js` (4 fichiers)
- [ ] Un fichier dont les tags ont été modifiés n'est plus reconnu : le retélécharger donne `<titre> (2)`
- [x] Rangement des docs : `MIGRATION_to_RASPBERRY.md` devient `docs/14-migration-raspberry.md`, index à jour
- [x] Une playlist YouTube va dans un dossier à son nom, les morceaux d'un set dans un dossier au nom du set ;
  un fichier est désigné par « dossier/fichier » (un niveau), la liste « Files in the folder » est groupée par dossier
- [ ] Un morceau déjà téléchargé ailleurs (racine, autre set) n'est pas recopié dans le dossier du set
- [ ] Essai réel d'une playlist et d'un set avec le vrai yt-dlp (titre de playlist : `%(playlist_title,playlist_id)s`)

## Docs (relevé du rangement du 2026-12-07)
- [ ] Sections YouTube API / OAuth Google périmées : 01 (objectifs), 02 (schéma), 04 §2, 05 (OAuth, `GOOGLE_*`),
  06 (Feature 1.1), 07 (sprints 5-6, timeline) ; à couper ou marquer « périmé »
- [ ] `10-testing-strategy.md` largement théorique (CI, configs jest, Lighthouse inexistants) : à réécrire ou archiver
- [ ] `05-authentication.md` : URL `localhost:3000` au lieu de `127.0.0.1:3001`
- [ ] Fiche du Sprint 12 dans `DONE/` : case « Revue de code et de sécurité » non cochée (faite au Sprint 13)
- [ ] Doublons : backlog de `07-roadmap.md` et `suivi/backlog.md` ; `12-deploiement.md` et `14-migration-raspberry.md`

## Synchronisation automatique (Sprint 16)
- [ ] Téléchargement YouTube automatique des sets suivis : nombre maximal de téléchargements par heure
- [ ] Idem : vérifier l'espace disque avant de télécharger
- [ ] Bilan de la dernière synchronisation gardé en mémoire seulement (perdu au redémarrage)
