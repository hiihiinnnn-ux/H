# API specification

The NestJS service publishes generated OpenAPI route metadata at `GET /v1/openapi.json`. Canonical input validation lives in `packages/shared/src/contracts.ts` and the route services. The current generated document identifies routes and bearer requirements. Request and response schema coverage is incomplete.

| Domain | Representative routes |
| --- | --- |
| Health and discovery | `GET /v1/health`, `GET /v1/stops`, `GET /v1/trips?from=<uuid>&to=<uuid>&date=YYYY-MM-DD` |
| Account | `POST /v1/auth/register`, `POST /v1/auth/login`, `GET /v1/auth/me`, `DELETE /v1/auth/sessions/:id` |
| Booking | `GET /v1/trips/:id/seats`, `POST /v1/bookings/hold`, `POST /v1/bookings/:id/confirm`, `GET /v1/bookings/:id/ticket` |
| Operator and groups | `POST /v1/operator/organizations`, `POST /v1/operator/organizations/:id/trips`, `GET /v1/groups`, `POST /v1/groups/:id/join` |
| Driver and tracking | `POST /v1/driver/trips/:id/start`, `POST /v1/driver/trips/:id/location`, `GET /v1/trips/:id/location`, `POST /v1/trips/:id/live` |
| Administration | `POST /v1/admin/review`, `POST /v1/admin/verify/:type/:id` |

Native requests send `Authorization: Bearer <opaque token>`. Browser requests use their app's same-origin gateway. Error responses use a machine-readable `code`, with HTTP 400 for invalid input, 401 for missing identity, 403 for missing privileges, 404 for inaccessible resources, 409 for state conflicts, and 429 for rate limits.

Hold requests send `tripId`, `from`, `to`, `seat` and a unique retry `key`. Retry with the same payload and key. A request that reuses the key with changed parameters receives a conflict. Driver location events send `samples[]` with a UUID, WGS84 latitude/longitude, accuracy in meters and an ISO timestamp. Socket clients send `{"token":"<one-use grant>"}` as their first message to `/v1/locations/live`.
