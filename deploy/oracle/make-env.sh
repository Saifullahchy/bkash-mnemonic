#!/usr/bin/env bash
# Creates deploy/oracle/.env from .env.example with six fresh random secrets.
# Never overwrites an existing .env.
set -euo pipefail
cd "$(dirname "$0")"

if [ -f .env ]; then
  echo ".env already exists; not touching it."
  exit 0
fi

cp .env.example .env
for key in SESSION_SECRET ADMIN_SESSION_SECRET ADMIN_2FA_KEY OPEN_TOKEN_SECRET FINGERPRINT_SALT PROXY_SECRET; do
  value=$(openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-56)
  sed -i.bak "s|^${key}=.*|${key}=${value}|" .env
done
rm -f .env.bak
chmod 600 .env

echo "Created deploy/oracle/.env with new secrets."
echo "Now fill in MONGODB_URI and IMAGEKIT_PRIVATE_KEY (and the domains if different):"
echo "  nano .env"
