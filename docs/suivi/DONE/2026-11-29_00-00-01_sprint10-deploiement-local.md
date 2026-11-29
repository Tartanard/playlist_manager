# Sprint 10 : Déploiement (en local)

**Décision (2026-11-29)** : déploiement sur la machine seulement, pour le moment.
**Docker reporté (2026-11-29)** : les cases non cochées sont suivies dans le backlog.

## Infrastructure
- [ ] Dockerfile backend (écrit)
- [ ] Dockerfile frontend (écrit ; ses étapes de build rejouées sans Docker)
- [ ] Docker Compose (écrit)
- [x] Variables d'environnement de production
- [x] Mode production sans Docker (`./quick_start.sh prod`)
- [x] Sauvegarde de la base

## Documentation
- [x] README utilisateur
- [x] Guide de déploiement
- [x] Documentation de l'API

## Essai
- [ ] Construction et lancement réels des conteneurs
- [ ] Essai avec le vrai compte

## À faire par l'utilisateur
Docker n'est pas utilisable aujourd'hui (pas de plugin Compose, utilisateur hors du groupe `docker`) :
voir les prérequis de `docs/12-deploiement.md`.

## Reporté (pas de mise en ligne)
SSL/TLS, hébergeurs, PostgreSQL, monitoring (Sentry)
