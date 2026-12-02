# Project H

- Work from the checkout containing this file. DARB is the temporary public brand. This repository contains one product with three web entry points, one native client, a NestJS API and a worker.
- Keep domain policies in the API and PostgreSQL. Clients never receive database credentials or grant permissions. Scope every organization query to an authorized membership. Require MFA for privileged sessions.
- Keep money in whole IQD, times in UTC, passenger display in Asia/Baghdad and strings in shared dictionaries. Use Iraqi Arabic in passenger screens and formal Arabic in regulatory screens.
- Preserve PostgreSQL seat allocation constraints and concurrency tests. Apply versioned migrations through the direct database connection. Review migration SQL and test on a disposable database before promoting. Destructive production migration requires explicit authorization and a recovery plan.
- Never commit env files, credentials, signing material, patient or passenger data, verification documents or outputs. Fixtures are restricted to development and test environments.
- Run lint, typecheck, unit tests, database integration, production builds and the relevant client tests. Report results actually observed. Use the deployment runbook for Vercel, Render, Neon and EAS.
