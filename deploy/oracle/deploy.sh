#!/usr/bin/env bash
# Download the latest images and (re)start everything. Safe to run again for every update:
#   ./deploy.sh            pull images built by GitHub Actions (any server, even 1 GB)
#   ./deploy.sh --build    build the images on this server instead (needs 4 GB+ memory)
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "No .env yet. Run ./make-env.sh first, then fill it in."
  exit 1
fi

if [ "${1:-}" = "--build" ]; then
  echo "==> Building images on this server"
  docker compose build
else
  echo "==> Downloading the latest images"
  docker compose pull
fi

echo "==> Creating missing database indexes"
docker compose run --rm --no-deps api node dist/scripts/syncIndexes.js

echo "==> Saving merchants of older campaigns (does nothing once done)"
docker compose run --rm --no-deps api node dist/scripts/backfillMerchants.js

echo "==> Starting"
docker compose up -d --no-build --remove-orphans
docker image prune -f >/dev/null

echo
docker compose ps
set -a; . ./.env; set +a
echo
echo "Offer site: https://${WEB_DOMAIN}"
echo "Admin:      https://${ADMIN_DOMAIN}"
echo "API:        https://${API_DOMAIN}/ready"
echo "Logs:       docker compose logs -f"
