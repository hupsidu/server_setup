#!/usr/bin/env bash
#
# Deploy Bindery to book.pust.in over FTP.
#
# Run this from your OWN machine (this repo's CI/agent sandbox blocks outbound
# FTP — only HTTPS/443 is allowed there, so the upload has to happen locally).
#
# Requires: lftp   (macOS: brew install lftp · Debian/Ubuntu: sudo apt install lftp)
#
# Usage:
#   FTP_PASS='your-password' ./deploy.sh
# or just run it and you'll be prompted for the password (nothing is stored).
#
set -euo pipefail

HOST="book.pust.in"
USER="f018a658"
# Web root on the server. If your files land above the public directory, set
# REMOTE_DIR to e.g. /htdocs, /public_html or /www .
REMOTE_DIR="${REMOTE_DIR:-/}"

cd "$(dirname "$0")"

if [[ -z "${FTP_PASS:-}" ]]; then
  read -r -s -p "FTP password for ${USER}@${HOST}: " FTP_PASS
  echo
fi

echo "Uploading Bindery to ${HOST}:${REMOTE_DIR} ..."

lftp -u "${USER},${FTP_PASS}" "${HOST}" <<BYE
set ftp:ssl-allow true
set ssl:verify-certificate no
lcd "$(pwd)"
mirror -R --verbose --delete-first=no \
  --include-glob index.html \
  --include-glob style.css \
  --include-glob app.js \
  --include-glob api.php \
  --include-glob README.md \
  ./ "${REMOTE_DIR}"
mirror -R --verbose ./vendor "${REMOTE_DIR%/}/vendor"
mirror -R --verbose ./data "${REMOTE_DIR%/}/data"
bye
BYE

echo "Done. Open https://${HOST}/"
