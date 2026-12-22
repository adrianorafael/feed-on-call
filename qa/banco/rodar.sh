#!/usr/bin/env bash
# Sobe um Postgres temporário, aplica as migrações do zero, roda os casos (um
# banco por arquivo, em paralelo) e derruba tudo, mesmo em falha.
# Uso: bash qa/banco/rodar.sh [caso]     PG_BIN, PORTA e TMPDIR são opcionais.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

PORTA="${PORTA:-55432}"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)}"
[ -x "$PG_BIN/initdb" ] || { echo "initdb não encontrado; defina PG_BIN" >&2; exit 2; }
TMP="$(mktemp -d "${TMPDIR:-/tmp}/oncall-banco.XXXXXX")"
COMO=()
# O Postgres não roda como root: nesse caso o cluster é do usuário postgres.
if [ "$(id -u)" -eq 0 ]; then
  chown postgres "$TMP"; COMO=(runuser -u postgres --)
  if ! "${COMO[@]}" test -w "$TMP"; then rmdir "$TMP"; TMP="$(mktemp -d /tmp/oncall-banco.XXXXXX)"; chown postgres "$TMP"; fi
fi
parar() {
  [ ! -f "$TMP/dados/postmaster.pid" ] || (cd / && ${COMO[@]+"${COMO[@]}"} "$PG_BIN/pg_ctl" -D "$TMP/dados" -m immediate -w stop >/dev/null 2>&1) || true
  rm -rf "$TMP"
}
trap parar EXIT
trap 'exit 130' INT TERM

(
  cd /
  ${COMO[@]+"${COMO[@]}"} "$PG_BIN/initdb" -D "$TMP/dados" -A trust -U postgres -E UTF8 --locale=C --no-sync >"$TMP/initdb.log" 2>&1
  ${COMO[@]+"${COMO[@]}"} "$PG_BIN/pg_ctl" -D "$TMP/dados" -l "$TMP/postgres.log" -w \
    -o "-p $PORTA -k $TMP -c listen_addresses=127.0.0.1 -c fsync=off" start >/dev/null || { tail -5 "$TMP/postgres.log" >&2; exit 1; }
)
psql_() { "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$TMP" -p "$PORTA" -U postgres "$@"; }
psql_ -c 'create database modelo'
psql_ -d modelo -f qa/banco/stubs.sql
for f in supabase/migrations/*.sql; do psql_ -d modelo --single-transaction -f "$f"; done
echo "migrações aplicadas do zero: $(ls supabase/migrations/*.sql | wc -l)"
for f in qa/banco/*.test.ts; do psql_ -c "create database t_$(basename "$f" .test.ts) template modelo"; done

BANCO_DE_TESTE="127.0.0.1:$PORTA" npx vitest run "qa/banco/${1:-}"
