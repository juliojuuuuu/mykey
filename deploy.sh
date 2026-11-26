#!/usr/bin/env bash
# Met à jour CrateKey sur le VPS : récupère le code, sauvegarde, reconstruit, redémarre, vérifie « healthy ».
# Usage (depuis ~/cratekey) :  ./deploy.sh
# Coupure : quelques secondes pendant le remplacement du conteneur.
set -euo pipefail
cd "$(dirname "$0")"

[ -f .env ] || { echo "Fichier .env manquant : copiez .env.example en .env et remplissez-le (voir README)."; exit 1; }
mkdir -p data

echo "→ Récupération du code"
git pull --ff-only

echo "→ Sauvegarde avant mise à jour"
./backup.sh

echo "→ Construction et redémarrage"
docker compose build
docker compose up -d

echo "→ Vérification de l'état de santé (jusqu'à 90 s)"
service=cratekey-web
status="none"
for _ in $(seq 1 45); do
  status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$service" 2>/dev/null || echo absent)"
  [ "$status" = "healthy" ] && break
  sleep 2
done
echo "  $service : $status"
if [ "$status" != "healthy" ]; then
  echo "ÉCHEC : $service n'est pas en bonne santé. Dernières lignes du journal :"
  docker logs --tail 40 "$service" || true
  echo "Pour revenir en arrière : git checkout <version précédente> puis ./deploy.sh"
  exit 1
fi
echo "✓ Déploiement terminé ($(git describe --tags --always))"
