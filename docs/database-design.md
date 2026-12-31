# Database design

PostgreSQL with Prisma. The schema is `apps/api/prisma/schema.prisma`, and migrations are in `apps/api/prisma/migrations`.

## Main entities

```mermaid
erDiagram
  User ||--|| FinancialProfile : has
  User ||--|| UserPreference : has
  User ||--o{ Session : has
  User ||--o{ FinancialAccount : owns
  User ||--o{ TransactionCategory : owns
  FinancialAccount ||--o{ Transaction : records
  TransactionCategory |o--o{ Transaction : groups
  Transaction |o--o{ Transaction : "refunded by"
  IncomeSource |o--o{ Transaction : "received as"
  RecurringExpense |o--o{ FinancialObligation : creates
  FinancialObligation |o--o{ Transaction : "paid by"
  TransactionCategory ||--o{ MonthlyBudget : limits
  User ||--o{ WishlistItem : wants
  PurchasePlan ||--|{ PurchasePlanItem : contains
  WishlistItem ||--o{ PurchasePlanItem : "planned in"
  WishlistItem |o--o| PurchaseRecord : "bought as"
  Transaction ||--o| PurchaseRecord : pays
  WishlistItem |o--o| SavingsGoal : "saved for by"
  SavingsGoal ||--o{ SavingsContribution : receives
  User ||--o{ FinancialSnapshot : has
  User ||--o{ FinancialInsight : has
  Simulation ||--|| SimulationResult : has
  AdvisorConversation ||--o{ AdvisorMessage : contains
  AdvisorMessage ||--o| AdvisorDraft : proposes
```

`UserProfile`, `PasswordResetToken`, `EmailVerificationToken`, `Notification` and `AuditLog` also belong to a user. Every table that holds personal data leads back to `User` and is deleted with it.

## Rules

- **Money** is `Decimal(18,2)` with a currency on records that stand alone.
- **Dates** such as a due date are `DATE`. Moments such as a login are timestamps.
- **Months** are text such as `2027-01`, which sorts correctly.
- **Balances are not stored.** They are the opening balance plus transactions, so they cannot drift.
- **Transactions are voided, not deleted**, so history stays explainable.

## Enforced by the database

These hold even if application code is wrong:

- Amounts are positive. Only an adjustment may be negative, and never zero.
- A transfer has two different accounts, and nothing else has a second account.
- A refund points to its original transaction.
- One occurrence of an income can be recorded once.
- One obligation for each recurring expense and due date.
- One budget for each category and month.
- One active purchase plan per user.
- One transaction or contribution for each idempotency key, so a repeated request cannot pay twice.

## Snapshots

`FinancialSnapshot` keeps one row per user and day: balance, safe to spend, projected end of month and the full position as JSON.

- It is written by the maintenance job, which runs every six hours. The first run of the user's day is kept, and later runs leave it alone.
- It is **never read to calculate a current figure**. It collects history now so that trends over time can be shown later. No screen reads it yet.
- Editing an old transaction does not rewrite old snapshots. They show what was known that day.

## Outdated plans

A purchase plan stores a fingerprint of the records, decisions, weights and planner version it was made from. When the current fingerprint differs, the app says the plan is outdated and offers to recalculate. Plans never change by themselves.
