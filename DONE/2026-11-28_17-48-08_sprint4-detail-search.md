# ✅ DONE - Sprint 4 : Détail playlist & Search

**Terminé le** : 2026-11-28 17:48:08
**Statut** : ✅ Code terminé, testé sur des données fictives. Vérifié avec le vrai compte le 2026-11-28.

## Livré
- `GET /api/playlists/search?q=` (+ BFF) ; `lastAddedAt` sur les playlists
- Page `/playlists/[id]` (réutilise la route des morceaux), liste virtualisée (react-window), filtre
- Dashboard : cartes cliquables, recherche, filtre par plateforme, tri (nom, ajout récent, nb de morceaux)
- Compte identifié par `users.spotify_id` (migration additive, rattachement à la prochaine connexion)
- `PLAN/04`, `PLAN/05`, roadmap à jour

## Décisions
- Tri par date = date du dernier morceau ajouté (Spotify ne donne pas de date de création) ;
  les playlists sans date connue sont à la fin
- Une date d'ajout absente reste vide (avant : date de la sync) ; les lignes déjà en base se corrigent
  quand la playlist est resynchronisée
- Pas d'endpoint générique `/playlists/:id` : à ajouter avec YouTube

## Vérifications
- Backend : 106 tests ; frontend : `tsc`, `eslint`, `next build`
- Navigateur headless sur données fictives : tri, recherche sans accents, 600 morceaux (15 lignes dans le DOM),
  playlist non accessible, ID inconnu, largeur 375 px, redirection si déconnecté
- Migration répétée sur une copie de la vraie base (aucune ligne perdue)
- Vérification avec le vrai compte confirmée le 2026-11-28
