# Sprint 13 : lecteur audio des sons téléchargés

Écouter dans l'application les fichiers du dossier de téléchargement, sans ouvrir un lecteur externe.
S'appuie sur la liste « Files in the folder » de la page « Downloads ».

- [ ] D'abord : revue de code et de sécurité du téléchargement (reportée au Sprint 12)
- [ ] Backend : route qui sert un fichier audio du dossier, avec les requêtes `Range` (avance et retour)
- [ ] Sécurité : session obligatoire, aucun accès hors du dossier (`..`, chemins absolus, liens symboliques),
  fichiers audio seulement
- [ ] BFF : relayer le flux et l'en-tête `Range` sans charger le fichier en mémoire
- [ ] Page « Downloads » : lecture / pause, barre de progression, volume, un seul son à la fois
- [ ] Message clair si le fichier a disparu ou n'est pas lisible par le navigateur
- [ ] Documentation : `docs/13-api.yaml` et `docs/11-guide-utilisateur.md`
- [ ] Tests (`./quick_start.sh test` et `e2e`)
- [ ] Essai réel avec un fichier m4a et un fichier mp3

Hors périmètre : enchaînement automatique, forme d'onde, annotations (voir Sprint 15, bibliothèque de sons).
