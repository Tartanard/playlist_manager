# Sprint 13 : lecteur audio des sons téléchargés

Écouter dans l'application les fichiers du dossier de téléchargement, sans ouvrir un lecteur externe.
S'appuie sur la liste « Files in the folder » de la page « Downloads ».

- [x] D'abord : revue de code et de sécurité du téléchargement (reportée au Sprint 12)
- [x] Backend : route qui sert un fichier audio du dossier, avec les requêtes `Range` (avance et retour)
- [x] Sécurité : session obligatoire, aucun accès hors du dossier (`..`, chemins absolus, liens symboliques),
  fichiers audio seulement
- [x] BFF : relayer le flux et l'en-tête `Range` sans charger le fichier en mémoire
- [x] Page « Downloads » : lecture / pause, barre de progression, volume, un seul son à la fois
- [x] Message clair si le fichier a disparu ou n'est pas lisible par le navigateur
- [x] Documentation : `docs/13-api.yaml` et `docs/11-guide-utilisateur.md`
- [x] Tests (`./quick_start.sh test` et `e2e`)
- [x] Essai réel avec un fichier m4a et un fichier mp3

Hors périmètre : enchaînement automatique, forme d'onde, annotations (voir Sprint 16, bibliothèque de sons).

## Revue (2026-11-29)

Sécurité : rien à corriger. Code : trois points importants corrigés, les mineurs sont au [backlog](../backlog.md).

- Un lien `/playlist` affiche désormais que toute la playlist sera téléchargée
- Plus de copie vers le dossier de destination (`rename`), donc plus de fichier tronqué
- Une conversion silencieuse n'est plus arrêtée tant que les fichiers changent (silence vérifié en réel :
  aucune sortie de yt-dlp pendant 50 s de conversion d'un fichier local)
