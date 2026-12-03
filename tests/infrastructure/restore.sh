#!/usr/bin/env bash
set -euo pipefail
: "${POSTGRES_CONTAINER:?Expected isolated CI PostgreSQL container}"
: "${RUNNER_TEMP:?Expected temporary CI directory}"

dump=$(mktemp "$RUNNER_TEMP/darb-restore.XXXXXX")
trap 'rm -f "$dump"' EXIT
docker exec "$POSTGRES_CONTAINER" pg_dump -U darb --dbname=darb_test --format=custom > "$dump"
docker exec "$POSTGRES_CONTAINER" createdb -U darb darb_restore_test
docker exec -i "$POSTGRES_CONTAINER" pg_restore -U darb --dbname=darb_restore_test --exit-on-error --no-owner < "$dump"

sql="SELECT json_build_array(
 (SELECT count(*) FROM accounts), (SELECT count(*) FROM bookings),
 (SELECT count(*) FROM tickets), (SELECT count(*) FROM subscriptions),
 (SELECT count(*) FROM governorates), (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL),
 (SELECT count(*) FROM pg_constraint WHERE contype='x' AND conrelid='bookings'::regclass));"
source=$(docker exec "$POSTGRES_CONTAINER" psql -U darb -d darb_test -At -v ON_ERROR_STOP=1 -c "$sql")
restored=$(docker exec "$POSTGRES_CONTAINER" psql -U darb -d darb_restore_test -At -v ON_ERROR_STOP=1 -c "$sql")
test "$source" = "$restored"
test "$(docker exec "$POSTGRES_CONTAINER" psql -U darb -d darb_restore_test -At -c 'SELECT count(*) FROM bookings' )" -gt 0
echo "Verified restore counts, migration history and the booking exclusion constraint."
