# Development guide

Setup steps are in the [README](../README.md).

## Where things go

| Change | Place |
| --- | --- |
| A formula, threshold or decision rule | `packages/financial-domain`, with a test and an update to [financial-engine.md](financial-engine.md) |
| Text for a calculated reason | `packages/financial-domain/src/messages.ts`, in both languages |
| A request or response shape | `packages/contracts` |
| An endpoint | `apps/api/src/modules/<area>` |
| A screen | `apps/web/src/features/<area>`, with a thin page in `src/app` |
| Interface text | `apps/web/src/messages/en.json` and `ar.json`. Keys are type-checked |

Rules to keep:

- The web app never calculates money. If a screen needs a figure, the API returns it.
- Do not use `number` for money.
- Every query filters by the signed-in user.
- Advisor tools only read. Anything that changes a record is a draft for the user to confirm.
- Use logical CSS classes (`ms-`, `pe-`, `text-start`) so Arabic works.

## Database changes

```bash
pnpm --filter @finora/api db:migrate --name describe_the_change
```

Check constraints and partial indexes are written by hand in the migration, because Prisma cannot describe them.

`pnpm db:local` stores its data in `.data/postgres` and listens on port 54339. Set `LOCAL_DB_PORT` to change it. Delete the folder to start again.

## Tests

- **Engine:** fast tests of every rule. Add the failing case before fixing a calculation.
- **API:** run against a real PostgreSQL. Set `TEST_DATABASE_URL` to use your own **empty** database.
- **Web:** component tests for the main screens and helpers.
- **Browser:** Playwright starts its own API (4100), web app (3100) and database. The first run needs `pnpm --filter @finora/web exec playwright install chromium`.

## Configuration

All settings are described in `.env.example`. The API checks them at start and stops with a clear message if one is wrong.

- **Email:** without `SMTP_URL`, messages are saved in `apps/api/.data/outbox` during development. In production they are **not delivered**, and the API logs an error at start.
- **Advisor:** set `ANTHROPIC_API_KEY` to use Claude. Without it, built-in rules answer. The default model, `claude-opus-5-6`, requires 30-day data retention. Under zero data retention, set `AI_MODEL=claude-opus-5-5`.
- **Refusals:** if the model declines a request, the Claude API may answer with a fallback model.

## Deployment

`docker-compose.yml` runs PostgreSQL, Redis, migrations, the API and the web app. Only the web app is published.

1. Put HTTPS in front of the web app. Secure cookies are required, and browsers accept them over HTTP only on `localhost`.
2. Set `WEB_ORIGIN` to the public address, exactly as people type it.
3. Set `TRUST_PROXY_HOPS` to the number of proxies in front of the API, counting Next.js as one. Rate limits use the wrong address otherwise.
4. Set `SMTP_URL`, or nobody can reset a password.
5. Back up the `postgres-data` volume.

`API_INTERNAL_URL` is a **build argument** for the web image. Changing it needs a rebuild.

### Render

`render.yaml` creates one free web service. The PostgreSQL database is on [Neon](https://neon.com). The web app and the API share a container (`infrastructure/docker/render.Dockerfile`), because free services cannot receive private traffic. Migrations run each time it starts.

1. In Neon, create a project in AWS Frankfurt (`aws-eu-central-1`), which is close to the Render service. Copy its connection string. Never commit it.
2. Push the repository to GitHub, GitLab or Bitbucket.
3. In Render, choose **New > Blueprint** and select the repository.
4. Paste the connection string into `DATABASE_URL`. Fill in or leave empty `ANTHROPIC_API_KEY` and `SMTP_URL`, then apply.

The public address is found automatically. If you add your own domain, set `WEB_ORIGIN` to it, for example `https://finora.example.com`.

Limits of the free plans:

- Neon's free plan allows 1 GB of storage and 100 compute hours (CU-hours) a month for each project. If the compute runs out, the app stops working until the next month or an upgrade, but the data stays.
- Neon keeps only 6 hours of restore history on the free plan. Export real records regularly with `pg_dump`.
- Neon pauses after 5 minutes without queries and wakes on the next one. Keep uptime monitors on `/api/v1/health`, because `/api/v1/health/ready` queries the database and keeps it awake.
- The service sleeps after 15 minutes without visitors. The next visit takes about a minute. Scheduled maintenance does not run while it sleeps, but runs soon after it wakes.
- Ports 25, 465 and 587 are blocked, so `SMTP_URL` needs a mail provider that accepts another port, such as 2525.
- Run one instance only. Rate limits and maintenance are handled inside the process.

`TRUST_PROXY_HOPS` is set to 3 for Render's proxies plus Next.js. Render does not document this number, so check it after the first deploy: the wrong value makes rate limits group people together or lets them be avoided.
