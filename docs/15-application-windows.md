# Application Windows (.exe)

`desktop/` emballe l'application dans Electron : une fenêtre sur le frontend, avec le backend et le frontend
lancés à côté (aucun Node à installer). Chaque personne utilise **ses propres clés Spotify**, saisies au premier
démarrage ; rien de secret n'est dans le .exe.

## Ce que fait l'application

| Élément | Où | Détail |
|---------|----|--------|
| Fenêtre | `desktop/main.js` | charge `http://127.0.0.1:3001` ; les liens YouTube / SoundCloud s'ouvrent dans le navigateur |
| Serveurs | `desktop/lib/servers.js` | backend (port libre, 127.0.0.1) puis frontend (3001), lancés avec le Node d'Electron ; arrêtés à la fermeture |
| Réglages | `desktop/lib/config.js` | remplace les `.env` : `settings.json` (clés Spotify, dossier de téléchargement) et `secrets.json` (clés générées au premier démarrage) |
| Données | `%APPDATA%\Playlist Finder\` | base `playlist_finder.db`, réglages, secrets, `logs\` |
| Téléchargements | `Musique\Playlist Finder` par défaut | modifiable dans « Settings… » |

Le port 3001 est fixe : c'est l'adresse de retour déclarée chez Spotify (`http://127.0.0.1:3001/api/auth/spotify/callback`).
Si un autre programme l'utilise, l'application le dit au démarrage.

## Premier démarrage d'une personne

1. Un écran demande le Client ID et le Client secret d'une application Spotify (https://developer.spotify.com/dashboard),
   et rappelle l'adresse de retour à y ajouter.
2. Ensuite, comme dans le navigateur : « Connect Spotify ».
3. Menu `Playlist Finder > Settings…` pour changer les clés ou le dossier ; `Open the logs` si quelque chose échoue.

Spotify en mode développement : seuls les comptes ajoutés dans le tableau de bord de l'application (25 au plus)
peuvent se connecter ; il faut donc y ajouter chaque personne.

## Construire le .exe (sous Windows)

Prérequis : Node 24 ou plus, installé sous Windows (pas dans WSL : les binaires seraient ceux de Linux).

```powershell
cd desktop
npm install
npm run dist          # prépare (stage), puis electron-builder --win
```

Résultat dans `desktop/dist/` : `Playlist-Finder-Setup-<version>.exe` (installateur) et
`Playlist-Finder-<version>-portable.exe`.

`npm run stage` (étape de `dist`) construit le frontend en mode « standalone », installe le backend en production,
télécharge `yt-dlp.exe` (dernière version) et prend `ffmpeg` / `ffprobe` dans `ffmpeg-static` / `ffprobe-static`.
Tout va dans `desktop/build/`. `npm run dist:dir` fabrique seulement le dossier non empaqueté (sans installateur).

Vérification rapide d'un build, sans clic : `PF_SMOKE=1 npx electron .` démarre les serveurs, charge la page,
affiche `SMOKE ok` et quitte (sous Windows PowerShell : `$env:PF_SMOKE=1; npx electron .`).

## Limites et points d'attention

- **Pas encore essayé sous Windows** (développé sous WSL/Linux : le paquet Linux démarre de bout en bout).
  Voir le fichier de suivi pour la liste des essais à faire.
- **Pas signé** : Windows SmartScreen affichera « Windows a protégé votre PC » (Informations complémentaires, Exécuter quand même).
  Signer demande un certificat de signature de code.
- **Licence de ffmpeg** : `ffmpeg-static` fournit une build GPL ; donner le .exe à d'autres personnes impose de
  respecter cette licence (fournir ou indiquer les sources, voir `ffmpeg.LICENSE` du paquet).
- **yt-dlp** : embarqué à la date du build ; YouTube change souvent, une version ancienne finit par échouer.
  Reconstruire pour la mettre à jour (pas de mise à jour automatique).
- **Arrêt des téléchargements** : sous Windows il n'y a pas de signaux ni de groupes de processus ; le backend utilise
  `taskkill /T /F` (`backend/src/services/ytdlp.js`) et l'application l'utilise pour arrêter les serveurs.
- **Windows** : si `electron-builder` échoue sur « Cannot create symbolic link » pendant le téléchargement de ses outils,
  activer le mode développeur de Windows ou lancer le terminal en administrateur.
- **SoundCloud** : comme dans le navigateur, le contenu reste en mémoire ; seuls les liens sont en base.
- Tailles : environ 400 Mo installés (Electron, Next.js, ffmpeg, ffprobe).
