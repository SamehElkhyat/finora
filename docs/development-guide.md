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
