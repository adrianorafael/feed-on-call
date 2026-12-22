#!/usr/bin/env bash
# Instalação de ponta a ponta, sem serviço externo: Postgres temporário,
# migrações, build de produção, um Supabase Auth de mentira e o percurso no
# navegador. Derruba tudo no fim, também em falha.
# Uso: bash qa/instalacao/rodar.sh
#   PG_BIN, TMPDIR, PORTA_PG, PORTA_APP e PORTA_AUTH são opcionais.
#   MANTER_REGISTRO=caminho copia para lá o registro do app.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

export PORTA_PG="${PORTA_PG:-55440}" PORTA_APP="${PORTA_APP:-3190}" PORTA_AUTH="${PORTA_AUTH:-3191}"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)}"
[ -x "$PG_BIN/initdb" ] || { echo "initdb não encontrado; defina PG_BIN" >&2; exit 2; }
[ -d node_modules/next ] || { echo "Rode npm ci antes." >&2; exit 2; }
for p in "$PORTA_PG" "$PORTA_APP" "$PORTA_AUTH"; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then echo "A porta $p já está em uso." >&2; exit 2; fi
done

TMP="$(mktemp -d "${TMPDIR:-/tmp}/oncall-instalacao.XXXXXX")"
BANCO="$TMP/banco"; APP="$TMP/app"; mkdir "$BANCO" "$APP"
COMO=(); GRUPO_BUILD=""; GRUPO_APP=""; PERCURSO=""
# O Postgres não roda como root: nesse caso o cluster é do usuário postgres, em pasta que ele alcança.
if [ "$(id -u)" -eq 0 ]; then
  COMO=(runuser -u postgres --); chmod 711 "$TMP"; chown postgres "$BANCO"
  if ! (cd / && "${COMO[@]}" test -w "$BANCO"); then rmdir "$BANCO"; BANCO="$(mktemp -d /tmp/oncall-instalacao-banco.XXXXXX)"; chown postgres "$BANCO"; fi
fi
parar() {
  local s=$?
  trap - EXIT INT TERM
  if [ -n "$PERCURSO" ]; then kill "$PERCURSO" 2>/dev/null || true; wait "$PERCURSO" 2>/dev/null || true; fi
  disown -a 2>/dev/null || true
  for g in "$GRUPO_APP" "$GRUPO_BUILD"; do [ -z "$g" ] || kill -KILL -- "-$g" 2>/dev/null || true; done
  # O build abre o tsc em outro grupo. O caminho é único desta rodada: só alcança o que saiu daqui.
  pkill -KILL -f "$APP/" 2>/dev/null || true
  [ ! -f "$BANCO/dados/postmaster.pid" ] || (cd / && ${COMO[@]+"${COMO[@]}"} "$PG_BIN/pg_ctl" -D "$BANCO/dados" -m immediate -w stop >/dev/null 2>&1) || true
  if [ "$s" -ne 0 ] && [ -s "$TMP/app.log" ]; then echo "Fim do registro do app:" >&2; tail -20 "$TMP/app.log" >&2; fi
  [ -z "${MANTER_REGISTRO:-}" ] || cp "$TMP/app.log" "$MANTER_REGISTRO" 2>/dev/null || true
  rm -rf "$TMP" "$BANCO"
  exit "$s"
}
trap parar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Todos os valores são sorteados a cada rodada, e só o que está em AMBIENTE chega ao app.
export SENHA_DO_BANCO; SENHA_DO_BANCO="$(openssl rand -hex 16)"
# scan-secrets:allow (sorteado, não é segredo guardado)
export CRON_SECRET; CRON_SECRET="$(openssl rand -hex 32)"
export FEEDONCALL_SEGREDO_LINKS; FEEDONCALL_SEGREDO_LINKS="$(openssl rand -hex 32)"
export FEEDONCALL_BANCO_URL="postgres://oncall_app:$SENHA_DO_BANCO@127.0.0.1:$PORTA_PG/postgres"
AMBIENTE=(env -i "PATH=$PATH" "HOME=$TMP" NEXT_TELEMETRY_DISABLED=1 FEEDONCALL_MODO=instalacao
  "FEEDONCALL_URL=http://localhost:$PORTA_APP" "FEEDONCALL_BANCO_URL=$FEEDONCALL_BANCO_URL"
  "FEEDONCALL_CHAVE_CIFRA=$(openssl rand -base64 32)" "FEEDONCALL_SEGREDO_LINKS=$FEEDONCALL_SEGREDO_LINKS" "CRON_SECRET=$CRON_SECRET"
  "NEXT_PUBLIC_SUPABASE_URL=http://localhost:$PORTA_AUTH" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=chave-publicavel-ficticia)

# O build acontece numa cópia: não toca no .next, no tsconfig.json nem no .env.local daqui.
# O Turbopack recusa node_modules que aponta para fora, então a pasta vai por ligação física (ou cópia, em outro disco).
tar -cf - --exclude=./node_modules --exclude=./.next --exclude=./.git --exclude='./.env*' --exclude=./qa . | tar -xf - -C "$APP"
cp -al node_modules "$APP/node_modules" 2>/dev/null || { rm -rf "$APP/node_modules"; cp -a node_modules "$APP/node_modules"; }
inicio=$SECONDS
setsid "${AMBIENTE[@]}" "CASA=$APP" bash -c 'cd "$CASA" && exec node_modules/.bin/next build' >"$TMP/build.log" 2>&1 &
GRUPO_BUILD=$!

(
  cd /
  # No Supabase, `postgres` não é superusuário. Aqui também não, para a migração provar que não precisa.
  ${COMO[@]+"${COMO[@]}"} "$PG_BIN/initdb" -D "$BANCO/dados" --auth-local=trust --auth-host=scram-sha-256 -U supabase_admin -E UTF8 --locale=C --no-sync >"$TMP/initdb.log" 2>&1 || { tail -5 "$TMP/initdb.log" >&2; exit 1; }
  ${COMO[@]+"${COMO[@]}"} "$PG_BIN/pg_ctl" -D "$BANCO/dados" -l "$BANCO/postgres.log" -w \
    -o "-p $PORTA_PG -k $BANCO -c listen_addresses=127.0.0.1 -c fsync=off" start >/dev/null || { tail -5 "$BANCO/postgres.log" >&2; exit 1; }
)
psql_() { "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$BANCO" -p "$PORTA_PG" -d postgres "$@"; }
psql_ -U supabase_admin -c 'create role postgres login createrole createdb replication bypassrls; alter database postgres owner to postgres'
psql_ -U supabase_admin -f qa/banco/stubs.sql -c 'grant usage on schema auth to postgres; grant all on all tables in schema auth to postgres'
for f in supabase/migrations/*.sql; do psql_ -U postgres --single-transaction -f "$f"; done
psql_ -U postgres -c "alter role oncall_app password '$SENHA_DO_BANCO'"
echo "ok migrações aplicadas do zero, sem superusuário"

if ! wait "$GRUPO_BUILD"; then GRUPO_BUILD=""; echo "O build falhou:" >&2; tail -40 "$TMP/build.log" >&2; exit 1; fi
GRUPO_BUILD=""
echo "ok build de produção em $((SECONDS - inicio)) s"
setsid "${AMBIENTE[@]}" "CASA=$APP" bash -c 'cd "$CASA" && exec node_modules/.bin/next start -p '"$PORTA_APP" >"$TMP/app.log" 2>&1 &
GRUPO_APP=$!; disown

# Em segundo plano para uma interrupção ser atendida na hora, e não só no fim do percurso.
SOCKET_DO_BANCO="$BANCO" REGISTRO_DO_APP="$TMP/app.log" node qa/instalacao/percurso.mjs &
PERCURSO=$!
wait "$PERCURSO"; PERCURSO=""
echo "ok tudo em $SECONDS s"
