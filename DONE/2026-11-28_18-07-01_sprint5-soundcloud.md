# ✅ DONE - Sprint 5 (+ partie SoundCloud du Sprint 6) : SoundCloud

**Terminé le** : 2026-11-28 18:17:21
**Statut** : ✅ Testé avec le profil réel et vérifié dans l'application le 2026-11-28.

## Livré
- Lien de profil : likes (« SoundCloud likes », épinglés en tête), playlists créées et aimées
- Lien d'une playlist (privée : avec son lien secret)
- Recherche, filtre par plateforme, badge, « Refresh SoundCloud », suppression du profil ou d'un lien
- Seuls les liens sont en base ; contenu en mémoire, relu au démarrage du backend

## Corrigé en passant
- Le service du Sprint 1 lisait des champs inexistants dans soundcloud-core 2.0
- Les routes `/api/soundcloud/*` et `middleware/auth.js` (authentification factice) sont supprimées

## Décisions
- Pas de connexion OAuth (abonnement Artist Pro obligatoire)
- Pas de stockage du contenu SoundCloud (conditions d'utilisation)
- **YouTube est mis de côté**

## Vérifications
- Backend : 138 tests ; frontend : `tsc`, `eslint`, `next build`
- Navigateur headless avec le profil réel : 82 likes, 3 playlists, redémarrage du backend, refresh, suppression
- Non testé : lien secret et lecteur de repli en réel

## Limites
- Accès non officiel (soundcloud-core + API web) : peut casser ; à revoir avant toute mise en ligne
- Le profil annonce 95 likes, 82 sont renvoyés
- Pas de lecture des likes ou playlists privés sans lien secret
