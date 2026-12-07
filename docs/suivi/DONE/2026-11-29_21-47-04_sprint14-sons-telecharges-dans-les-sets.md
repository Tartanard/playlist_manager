# Sprint 14 : sons téléchargés dans les playlists (sets)

Ajouter les fichiers du dossier de téléchargement aux sets de l'application, à côté des morceaux Spotify et SoundCloud.
Les playlists visées sont les sets (meta-playlists) : rien n'est envoyé sur les comptes Spotify ou SoundCloud.

- [x] Choisir l'identifiant d'un fichier local : `meta_playlist_tracks` ne garde que plateforme + identifiant,
  et un nom de fichier change si le fichier est renommé ou déplacé
- [x] Backend : accepter les fichiers locaux dans les sets (plateforme `local`) : ajout, retrait, ordre
- [x] Sécurité : seuls les fichiers audio du dossier de téléchargement peuvent être ajoutés
- [x] Page « Downloads » : « ajouter à un set » (set existant ou nouveau)
- [x] Page d'un set : afficher les fichiers locaux avec leur origine ; signaler un fichier introuvable sans le retirer
- [x] Vérifier la recherche, les doublons et la combinaison de sets avec des fichiers locaux
- [x] Documentation : `docs/03-database-schema.md`, `docs/13-api.yaml` et `docs/11-guide-utilisateur.md`
- [x] Tests (`./quick_start.sh test` et `e2e`)
- [x] Essai réel avec un set mêlant fichiers locaux et morceaux Spotify (validé le 2026-12-07)

Lecture dans un set : voir le [Sprint 13](../DONE/2026-11-29_21-44-18_sprint13-lecteur-audio.md).

## Choix (2026-12-07)

- **Identifiant** : SHA-256 du contenu (`external_id`), plus le dernier nom connu dans la table `local_files`.
  Renommé : retrouvé par le contenu. Tags modifiés dans un autre logiciel : retrouvé par le nom. Renommé *et*
  modifié : « Not found ». Le nom seul cassait au renommage ; l'id YouTube du nom n'existe pas pour un fichier
  posé à la main.
- **Ajout** : le navigateur envoie le nom (`{platform: 'local', file}`), le backend vérifie le fichier (même
  contrôle que le lecteur : racine du dossier, m4a/mp3, pas de lien symbolique) et calcule l'empreinte.
  Retrait et ordre passent par l'empreinte, comme les autres morceaux.
- **Coût** : empreintes gardées en mémoire (taille + date). Tout le dossier n'est relu que si un fichier n'est
  plus sous son dernier nom.
- **Origine** : titre sans l'extension ni `[id]`, lien vers la vidéo YouTube si le nom la donne, nom de fichier
  en sous-titre, pastille « Local file » ; introuvable : « Not found » et « File not found: <nom> ».
- **Vérifié** : un même contenu sous deux noms est un doublon ; les fichiers ne peuvent pas être une source
  (« Add a playlist ») ; la recherche des morceaux ne change pas (les fichiers n’y sont pas, voir Sprint 16).

Tests : 17 tests backend (`localFiles.routes.test.js`), 1 parcours E2E (nouveau set, set existant, renommage,
fichier supprimé, retrait dans l'éditeur).

Hors périmètre : lecture d'un fichier depuis la page du set (le lecteur reste sur « Downloads »).
