# Finora

Finora helps one person decide what they can safely spend, what to buy, and when. It keeps income, bills, savings and a wishlist in one place, and calculates every answer from those records.

- **Safe to spend:** money left after bills, the emergency reserve and savings are protected, with the working shown.
- **Purchase planning:** each wishlist item gets a decision (buy now, plan for next month, save first and so on), a month, and a schedule for setting money aside. No money is promised to two items.
- **Simulator:** compare a decision with today without changing any record.
- **Advisor:** answers questions from the same calculations. It uses Claude when a key is set, and built-in rules otherwise.
- English and Arabic (right to left), dark and light, desktop and phone.

Finora is a planning tool, not regulated financial advice. It does not connect to banks or convert currencies.

## Run it with Docker

```bash
cp .env.example .env      # set POSTGRES_PASSWORD and JWT_ACCESS_SECRET
docker compose up --build
```

Open http://localhost:3000 and create an account.

## Deploy it to Render

`render.yaml` sets up the app on Render's free plan, with a PostgreSQL database on Neon. See [the steps and limits](docs/development-guide.md#render).

## Run it for development

Needs Node.js 22.12 or later and pnpm 10. No Docker or PostgreSQL install is required.

```bash
pnpm install
cp .env.example .env      # set JWT_ACCESS_SECRET
pnpm db:local             # keep this running in its own terminal
pnpm db:migrate
pnpm db:seed              # optional: resets the demo account
pnpm dev
```

- App: http://localhost:3000
- API documentation: http://localhost:4000/api/docs
- Demo account: `demo@finora.local` / `demo-password-1` (sample data, refused in production)

## Check it

| Command | What it does |
| --- | --- |
| `pnpm typecheck` / `pnpm lint` | Types and lint rules |
| `pnpm test` | Engine, web component and API tests. The API tests start their own PostgreSQL |
| `pnpm test:e2e` | Browser journeys on a separate database and ports. Run `pnpm build` first |
| `pnpm build` | Production builds |

## Documentation

- [Architecture](docs/architecture.md): how the parts fit, security, domain model, risks and roadmap
- [Financial engine](docs/financial-engine.md): every formula, weight and threshold
- [Database design](docs/database-design.md): entities, constraints and snapshots
- [API reference](docs/api-reference.md)
- [Development guide](docs/development-guide.md): conventions, configuration and deployment
