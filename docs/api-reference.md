# API reference

Base path: `/api/v1`. The running API serves full request and response schemas at `/api/docs`.

## Conventions

- **Authentication:** `HttpOnly` cookies set by register, login and refresh.
- **Requests that change data** need an `X-Finora-Client` header with any value, such as `web`. If the browser sends an `Origin`, it must match `WEB_ORIGIN`. Otherwise the API returns 403.
- **Money** is a string such as `"1500.50"`. **Dates** are `YYYY-MM-DD`. **Months** are `YYYY-MM`.
- **Idempotency:** send an `Idempotency-Key` header when recording money. A repeat with the same key does not record it twice.
- **Errors:** `{ "code", "message", "fields"?, "requestId" }`. `fields` maps a field to a message key.

| Status | Meaning |
| --- | --- |
| 400 | Validation failed |
| 401 | Not signed in, or the session ended |
| 403 | Blocked by the origin check or not allowed |
| 404 | Not found, or it belongs to someone else |
| 409 | Conflicts with the current state |
| 422 | A money rule was broken, such as mixing currencies or refunding too much |
| 429 | Too many requests |

## Endpoints

### Authentication and user

| Method and path | Purpose |
| --- | --- |
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Manage the session |
| `POST /auth/forgot-password`, `/auth/reset-password`, `/auth/change-password` | Manage the password |
| `POST /auth/verify-email`, `/auth/resend-verification` | Confirm the email |
| `GET /auth/sessions`, `DELETE /auth/sessions/:id` | See and end sessions |
| `GET`, `PATCH`, `DELETE /users/me` | Account. Deleting needs the password |
| `PATCH /users/me/preferences` | Language, theme, notifications, AI and priority weights |
| `GET /users/me/export` | All of the user's data |
| `GET`, `PATCH /financial-profile`, `POST /financial-profile/onboarding` | Currency, reserve, allocation and first setup |

### Records

| Method and path | Purpose |
| --- | --- |
| `GET`, `POST /accounts`, `PATCH`, `DELETE /accounts/:id` | Accounts |
| `GET`, `POST /categories`, `PATCH`, `DELETE /categories/:id` | Categories |
| `GET`, `POST /income`, `PATCH`, `DELETE /income/:id` | Income sources |
| `POST /income/:id/receive` | Record an income payment |
| `GET`, `POST /transactions`, `GET`, `PATCH`, `DELETE /transactions/:id` | Transactions. Deleting voids |
| `POST /transactions/:id/refund` | Record a refund |
| `GET`, `POST /recurring-expenses`, `PATCH`, `DELETE /recurring-expenses/:id` | Recurring expenses |
| `GET`, `POST /obligations`, `PATCH`, `DELETE /obligations/:id` | Bills |
| `POST /obligations/:id/pay`, `/skip`, `/reopen` | Change a bill's status |
| `GET /budgets?month=`, `PUT /budgets`, `POST /budgets/copy-previous` | Monthly budgets |

### Planning

| Method and path | Purpose |
| --- | --- |
| `GET /wishlist?view=&search=`, `POST /wishlist`, `GET`, `PATCH`, `DELETE /wishlist/:id` | Wishlist |
| `POST /wishlist/:id/purchase` | Record that an item was bought |
| `GET /purchase-plans/current` | Active plan and whether it is outdated |
| `POST /purchase-plans/generate`, `POST /purchase-plans/:id/recalculate` | Make or update the plan |
| `PATCH /purchase-plans/:id/items/:itemId` | Accept, reject, move, lock or limit. `itemId` is the **plan item** id, not the wishlist id |
| `GET`, `POST /savings-goals`, `PATCH`, `DELETE /savings-goals/:id` | Goals |
| `GET`, `POST /savings-goals/:id/contributions` | Contributions |
| `GET`, `POST /simulations`, `GET`, `DELETE /simulations/:id` | Scenarios |

### Guidance

| Method and path | Purpose |
| --- | --- |
| `GET /financial-overview`, `GET /financial-overview/safe-to-spend` | Dashboard figures |
| `POST /financial-engine/evaluate-purchase` | Evaluate an item without saving it |
| `GET /ai-advisor/status` | Which mode answers |
| `GET`, `POST /ai-advisor/conversations`, `GET`, `DELETE /ai-advisor/conversations/:id` | Conversations |
| `POST /ai-advisor/conversations/:id/messages` | Ask a question |
| `POST /ai-advisor/drafts/:id/confirm`, `/dismiss` | Decide on a proposed record |
| `GET /insights`, `POST /insights/:id/dismiss` | Insights |
| `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read` | Notifications |
| `GET /reports?from=&to=`, `GET /reports/monthly?month=` | Reports |

### Health

| Method and path | Purpose |
| --- | --- |
| `GET /health` | The process is running |
| `GET /health/ready` | The database can be reached |
