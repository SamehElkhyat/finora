# Architecture

## Overview

```mermaid
flowchart LR
  Browser -->|same origin| Web["apps/web<br/>Next.js"]
  Web -->|/api/v1 rewrite| API["apps/api<br/>NestJS"]
  API --> Engine["packages/financial-domain<br/>pure calculations"]
  API --> DB[(PostgreSQL)]
  API -.->|optional| Redis[(Redis)]
  API -.->|optional| Claude["Claude API"]
  API -.->|optional| SMTP
  Web --> Contracts["packages/contracts<br/>schemas and types"]
  API --> Contracts
```

| Part | Responsibility | Must not |
| --- | --- | --- |
| `packages/financial-domain` | All financial calculations, dates, money and message texts (EN/AR) | Read the clock, a database or the network |
| `packages/contracts` | Zod request schemas and response types shared by both apps | Contain logic |
| `apps/api` | Authentication, records, loading engine input, storing results | Repeat a formula from the engine |
| `apps/web` | Screens and forms | Calculate balances or advice |

A request that needs a calculation follows one path. `EngineInputService` loads the user's records into an `EngineInput`, the engine returns a result, and the API stores or returns it. The dashboard, planner, simulator, insights and advisor all use this path, so they cannot disagree.

## Decisions

| Decision | Reason |
| --- | --- |
| Modular monolith | One deployable API is enough at this size. Modules follow the business areas. |
| Money is a decimal string in JSON, `Decimal(18,2)` in PostgreSQL and `decimal.js` in the engine | Floating point loses money. |
| The engine returns message codes with parameters | The same reason can be shown in English or Arabic without recalculating. |
| Next.js forwards `/api/v1` to the API | Cookies stay first-party and there is no CORS. The address is fixed when the web app is built. |
| One currency per user | Converting needs a trusted rate source. Finora refuses to mix currencies instead of guessing. |
| Language comes from a cookie and the saved preference, not the URL | Pages are private, so per-language URLs have no value. |
| Redis is optional | A single instance runs its maintenance on a timer. BullMQ runs it once across several instances. |

## Domain model

- **Ledger:** accounts and transactions. A balance is the opening balance plus transactions. It is never stored.
- **Commitments:** recurring expenses create dated obligations. A *bill* is owed on a date. An *envelope* (such as groceries) is a monthly amount that shrinks as money is spent in its category.
- **Intentions:** wishlist items, purchase plans, savings goals and budgets.
- **Results:** snapshots, insights, simulations and advisor messages. They describe the records and can be recalculated.

Contributions to savings goals mark money for a purpose. They do not move it between accounts.

## Advisor

1. The model gets read-only tools that call the engine, plus one tool that prepares a *draft*. It receives the question, figures, and the names of bills, goals and wishlist items. It does not receive the user's name, email, accounts, notes or list of transactions.
2. Its answer must match a JSON schema.
3. A draft changes nothing until the user confirms it. The API then validates it again and saves it through the normal service.
4. If there is no key, the user has turned AI off, or the call fails, the built-in rules answer. The screen says which one answered.

## Security

- Passwords are hashed with Argon2. Session, reset and verification tokens are stored only as hashes.
- The access token lasts 15 minutes. The refresh token lasts 30 days and changes on each use. Both are in `HttpOnly` cookies, never in browser storage or response bodies.
- Requests that change data need a custom header, which other sites cannot send, and an `Origin` that matches `WEB_ORIGIN` when there is one.
- Every query is limited to the signed-in user. Another user's record returns 404, which the API tests cover.
- The web app sends a content security policy with a nonce. Referrers are off because reset links carry tokens.
- Rate limits are 300 requests a minute in general and 10 for sensitive sign-in routes. **They are counted in memory per API instance**, so several instances need a shared store.
- Production refuses to start with insecure cookies or rate limiting off.

## Risks

| Risk | Current answer |
| --- | --- |
| People treat advice as certain | Reasons and working are shown, and the advisor says it is for planning only |
| A user forgets to record spending | Balances are only as good as the records. Bank import is on the roadmap |
| Rules of thumb do not suit everyone | Priority weights, reserve and allocation can be changed |
| The model gives a wrong figure | Figures come from tools, but text is still generated. The key figures shown beside it come from the engine |
| Dates differ between server and user | "Today" always uses the user's time zone |

## Roadmap

1. Import statements from CSV, with duplicate detection
2. Shared store for rate limits, then several API instances
3. Exchange rates from a named source, with the rate and date shown
4. Shared household budgets
5. Push notifications
