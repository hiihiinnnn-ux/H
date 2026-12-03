#!/usr/bin/env bash
set -euo pipefail
: "${REDIS_CONTAINER:?Expected isolated CI Redis container}"
: "${POSTGRES_CONTAINER:?Expected isolated CI PostgreSQL container}"
: "${TEST_DATABASE_URL:?Expected disposable PostgreSQL connection}"
export DATABASE_URL="$TEST_DATABASE_URL"
export REDIS_URL=redis://127.0.0.1:6379
export NODE_ENV=production
worker=''
cleanup() {
  if [[ -n "$worker" ]]; then kill -TERM "$worker" 2>/dev/null || true; wait "$worker" || true; fi
}
trap cleanup EXIT
redis() { docker exec "$REDIS_CONTAINER" redis-cli "$@"; }
sql() { docker exec "$POSTGRES_CONTAINER" psql -U darb -d darb_test -At -v ON_ERROR_STOP=1 -c "$1"; }
test "$(redis CONFIG GET maxmemory-policy | tail -1)" = noeviction
test "$(redis CONFIG SET appendonly yes)" = OK
test "$(redis CONFIG GET appendfsync | tail -1)" = everysec
docker exec -i "$POSTGRES_CONTAINER" psql -U darb -d darb_test -v ON_ERROR_STOP=1 < infrastructure/neon/runtime-grants.sql
test "$(sql "SELECT has_column_privilege('darb_worker_runtime','accounts','password_hash','SELECT')")" = f
test "$(sql "SELECT has_table_privilege('darb_api_runtime','audit_logs','DELETE')")" = f

start_worker() {
  (cd apps/worker && PGOPTIONS='-c role=darb_worker_runtime' exec node dist/main.mjs) &
  worker=$!
}
wait_for_cleanup() {
  local marker=$1
  for _ in {1..45}; do
    kill -0 "$worker"
    if [[ "$(sql "SELECT count(*) FROM rate_counters WHERE scope='$marker'")" == 0 ]] &&
       [[ "$(redis ZCARD bull:darb-maintenance:completed)" -gt 0 ]]; then return; fi
    sleep 1
  done
  echo "Timed out waiting for worker cleanup" >&2
  return 1
}

sql "INSERT INTO rate_counters (scope,bucket,hits) VALUES ('ci-worker-first',0,1)"
start_worker
wait_for_cleanup ci-worker-first
kill -TERM "$worker"
wait "$worker"
worker=''
test "$(redis ZCARD bull:darb-maintenance:repeat)" = 3
sql "INSERT INTO rate_counters (scope,bucket,hits) VALUES ('ci-worker-restart',0,1)"
start_worker
wait_for_cleanup ci-worker-restart
test "$(redis ZCARD bull:darb-maintenance:repeat)" = 3
echo "Redis persistence, worker restart, database cleanup and three deduplicated schedules passed."
