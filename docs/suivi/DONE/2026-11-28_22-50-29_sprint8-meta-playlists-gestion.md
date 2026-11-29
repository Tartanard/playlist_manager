# ✅ DONE - Sprint 8 : Meta-playlists (gestion)

**Date de création** : 2026-11-28 22:50:29
**Détail** : `docs/07-roadmap.md` (Sprint 8)

## 📋 Sprint 8
- [x] Backend : renommer / décrire, supprimer, retirer un morceau, déplacer un morceau
- [x] Routes BFF correspondantes
- [x] Badge « Meta » sur le dashboard
- [x] Page `/meta/[id]/edit` : nom, description, glisser-déposer (dnd-kit), retrait, ajout de morceaux
- [x] Confirmation avant suppression d'une meta-playlist
- [x] Essai avec le vrai compte (et glisser-déposer sur un écran tactile) : validé par l'utilisateur le 2026-11-29

## Choix faits
- `PUT /:id/reorder` reçoit un déplacement `{platform, id, position}`, pas la liste complète
- Retrait : `DELETE /:id/tracks/:platform/:trackId` (l'identifiant seul serait ambigu)
- Retirer un morceau ne demande pas de confirmation (il peut être rajouté)
- Les meta-playlists ont leur propre section du dashboard : la recherche et le tri ne les couvrent pas
