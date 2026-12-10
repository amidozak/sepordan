#!/bin/sh
set -e
DB_FILE="${DB_PATH:-/data/sepordan.sqlite}"
DB_DIR=$(dirname "$DB_FILE")
mkdir -p "$DB_DIR"

if [ ! -f "$DB_FILE" ]; then
  echo "No database at $DB_FILE — seeding demo data once…"
  ALLOW_SEED_RESET=true npx tsx src/seed.ts
fi

exec npx tsx src/index.ts
