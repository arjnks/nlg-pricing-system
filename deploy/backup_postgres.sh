#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/nlg_pricing}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "${BACKUP_DIR}/nlg_pricing_${STAMP}.dump"
find "$BACKUP_DIR" -name "nlg_pricing_*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "Backup written: ${BACKUP_DIR}/nlg_pricing_${STAMP}.dump"
