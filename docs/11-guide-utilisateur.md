# Guide utilisateur

Ouvrir **http://127.0.0.1:3001** (pas `localhost` : Spotify le refuse). L'interface est en anglais.

## Se connecter
« Connect Spotify » sur la page d'accueil, puis accepter chez Spotify. « Disconnect » supprime les jetons
enregistrés.

## Se repérer
La barre à gauche (bouton « Menu » sur téléphone) mène à la bibliothèque (« Library »), aux sources (« Sources »),
aux téléchargements (« Downloads ») et à chacun des sets.

## Bibliothèque
- « Open my library » depuis l'accueil : les playlists Spotify et SoundCloud
- « Refresh Spotify » : relire après un changement sur Spotify
- La recherche porte sur les playlists, les titres et les artistes, sans tenir compte des accents
- « Tracks not accessible » : Spotify ne donne le contenu que des playlists possédées ou collaboratives

## Sources
Le compte Spotify (déconnexion, reconnexion) et SoundCloud. Pour SoundCloud, coller le lien de son profil (likes
et playlists publiques) ou d'une playlist (lien secret pour une privée). Seul le lien est enregistré.
« Refresh SoundCloud » relit le contenu.

« Automatic sync » : si `SYNC_EVERY_MINUTES` est réglé dans `backend/.env`, les playlists Spotify et SoundCloud
sont relues toutes seules (par exemple toutes les heures), puis les sets qui suivent leurs sources sont mis à
jour. Le panneau affiche le temps restant avant le prochain passage (compte à rebours, la date exacte au survol)
et le bilan du dernier : playlists changées, morceaux ajoutés, sources illisibles. « Refresh now » fait tout
de suite la même synchronisation pour votre compte (Spotify, SoundCloud, puis les sets suivis), même si le
minuteur est désactivé ; le prochain passage automatique ne bouge pas. Si l'accès Spotify a été retiré, le
panneau le signale avec « Reconnect Spotify » : la synchronisation de Spotify attend la reconnexion. Après une
erreur de SoundCloud, le minuteur attend une heure ; « Refresh now » réessaie aussitôt.

## Sets
Un set mélange des morceaux de plusieurs plateformes et des fichiers téléchargés. Il n'existe que dans
Playlist Finder.

1. « + New set » : un nom, puis des playlists entières (la première est la base) et/ou des morceaux
2. « Save » : les doublons sont gardés une seule fois
3. « Edit » : renommer, ajouter, retirer, glisser un morceau par sa poignée (au clavier : espace, flèches,
   espace), supprimer le set

Par défaut, un nouveau set suit les playlists d'origine (« Follow the source playlists » coché sur la page du
set, panneau « Source playlists ») ; décocher pour en faire une simple copie qui ne change plus. Tant qu'il les
suit :

- les nouveaux morceaux de ces playlists arrivent à la fin du set, à chaque « Refresh » et à chaque
  synchronisation automatique ; en recochant, ceux ajoutés pendant que le suivi était coupé arrivent tout de suite
- après chaque « Refresh » et chaque synchronisation automatique, les morceaux du set sans fichier sont
  téléchargés depuis YouTube en arrière-plan (comme « Download from YouTube », un set après l'autre, au format
  du dernier téléchargement du set) ; un morceau sans vidéo trouvée n'est jamais recherché à nouveau
  par un « Refresh », même après un redémarrage : seul « Download from YouTube » le recherche. Un téléchargement qui a
  échoué (réseau, vidéo indisponible) est retenté.
  Il faut un dossier de téléchargement (`DOWNLOAD_DIR`)
- « Refresh » sur la page d'un set fait la même chose pour ce set seul : relit ses playlists sources, puis
  télécharge ses morceaux sans fichier (même si le set ne suit pas ses sources : il garde alors ses morceaux)
- un morceau retiré d'une playlist source reste dans le set, marqué « No longer in the source » : le retirer à
  la main si besoin
- un morceau retiré du set à la main ne revient jamais, même s'il est toujours dans la playlist
- « Remove » à côté d'une source : le set ne la suit plus, ses morceaux restent
- une source illisible (« Not readable ») est ignorée jusqu'à ce qu'elle redevienne lisible

Un set créé avant cette fonction ne connaît pas ses playlists d'origine : refaire « Add a playlist » avec les
mêmes playlists dans « Edit » (les morceaux déjà présents ne sont pas ajoutés deux fois).

Fichiers téléchargés : sur « Downloads », cocher des fichiers de « Files in the folder », puis « Add to a set »
(un set existant ou un nouveau). Ils apparaissent comme « Local file », avec leur nom de fichier ; le titre
mène à la vidéo YouTube d'origine. Un fichier renommé est retrouvé. Un fichier supprimé ou déplacé hors du
dossier reste dans le set, marqué « Not found » : le remettre dans le dossier, ou le retirer du set.

Télécharger tout un set : sur la page du set, « Download from YouTube » (m4a ou mp3), dans un dossier au nom du
set. Chaque morceau Spotify
ou SoundCloud est cherché sur YouTube ; la vidéo retenue a la même durée (à quelques secondes près) et le même
titre, et n'est pas une autre version (live, cover, remix…) sauf si le morceau en est une. Un morceau à la fois ;
« Cancel » arrête. Un morceau téléchargé est marqué « Downloaded » (lien vers la vidéo) ; « File gone » si le
fichier a quitté le dossier (un nouveau « Download from YouTube » le reprend). Les morceaux sans vidéo sûre sont
listés sous « Skipped or failed », avec la raison et le résultat le plus proche : s'il est bon, coller son lien
sur « Downloads ». La progression est perdue au redémarrage du serveur, pas les fichiers ni les marques.

## Téléchargements
Pour ses propres vidéos YouTube ou des contenus sous licence libre.

1. « Downloads » : coller le lien d'une vidéo ou d'une playlist (200 éléments au plus)
2. Choisir le format. Sans compte Premium, YouTube ne fournit pas mieux qu'environ 130 à 145 kb/s : un fichier de 3 à 5 Mo est normal
   - m4a (par défaut) : AAC d'origine, 128 kb/s, sans réencodage, lu partout ; presque rien au-dessus de 16 kHz.
     Avec [YouTube Premium](12-deploiement.md#youtube-premium-facultatif) (facultatif) : 256 kb/s, le meilleur choix
   - mp3 : réencodé depuis la meilleure source (VBR maximal) ; un peu plus d'aigus que le m4a à 128 kb/s, plus lourd
3. Pour toute une playlist à partir d'un lien de vidéo, cocher « Download the whole playlist »
   (un lien de playlist prend toujours toute la playlist)

Les fichiers arrivent dans le dossier affiché sur la page, nommés d'après le titre de la vidéo ; une playlist va
dans un dossier à son nom. Un fichier déjà présent n'est jamais écrasé : la même vidéo n'est pas téléchargée deux
fois, une autre vidéo du même titre devient « titre (2) ». « Cancel »
arrête un téléchargement ; « Remove » retire la ligne sans supprimer les fichiers. La liste « Your downloads »
est vidée au redémarrage du serveur, mais « Files in the folder » affiche toujours les fichiers m4a et mp3
du dossier et de ses dossiers (un niveau, regroupés par dossier ; une case coche tout un dossier). Les vidéos
privées ne sont pas accessibles.

« Play » écoute un fichier de la liste ; le lecteur permet de mettre en pause, d'avancer et de régler le volume.
Un seul son joue à la fois, et la lecture s'arrête quand on quitte la page.

## Apparence
En bas de la barre à gauche : thème sombre (par défaut), clair ou celui du système.
