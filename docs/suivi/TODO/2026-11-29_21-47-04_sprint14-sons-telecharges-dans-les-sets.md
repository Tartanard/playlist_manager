# Sprint 14 : sons téléchargés dans les playlists (sets)

Ajouter les fichiers du dossier de téléchargement aux sets de l'application, à côté des morceaux Spotify et SoundCloud.
Les playlists visées sont les sets (meta-playlists) : rien n'est envoyé sur les comptes Spotify ou SoundCloud.

- [ ] Choisir l'identifiant d'un fichier local : `meta_playlist_tracks` ne garde que plateforme + identifiant,
  et un nom de fichier change si le fichier est renommé ou déplacé
- [ ] Backend : accepter les fichiers locaux dans les sets (plateforme `local`) : ajout, retrait, ordre
- [ ] Sécurité : seuls les fichiers audio du dossier de téléchargement peuvent être ajoutés
- [ ] Page « Downloads » : « ajouter à un set » (set existant ou nouveau)
- [ ] Page d'un set : afficher les fichiers locaux avec leur origine ; signaler un fichier introuvable sans le retirer
- [ ] Vérifier la recherche, les doublons et la combinaison de sets avec des fichiers locaux
- [ ] Documentation : `docs/03-database-schema.md`, `docs/13-api.yaml` et `docs/11-guide-utilisateur.md`
- [ ] Tests (`./quick_start.sh test` et `e2e`)
- [ ] Essai réel avec un set mêlant fichiers locaux et morceaux Spotify

Lecture dans un set : voir le [Sprint 13](../DONE/2026-11-29_21-44-18_sprint13-lecteur-audio.md).
