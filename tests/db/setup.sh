#!/usr/bin/env bash
# Recria o banco de teste ff_test: stub do Supabase + migrações em ordem.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
service postgresql start >/dev/null 2>&1 || true
for _ in $(seq 1 30); do
  runuser -u postgres -- pg_isready -q && break
  sleep 1
done
runuser -u postgres -- psql -qc "alter user postgres password 'postgres'"
runuser -u postgres -- psql -qc "drop database if exists ff_test"
runuser -u postgres -- createdb ff_test
export PGPASSWORD=postgres
URL="postgres://postgres:postgres@localhost:5432/ff_test"
psql "$URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/tests/db/supabase-stub.sql"
for f in $(ls "$ROOT"/supabase/migrations/*.sql | sort); do
  psql "$URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
