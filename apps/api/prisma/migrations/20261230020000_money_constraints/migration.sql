-- Track the date from which schedules apply.
ALTER TABLE "IncomeSource" ADD COLUMN "effectiveFrom" DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE "IncomeSource" ALTER COLUMN "effectiveFrom" DROP DEFAULT;
ALTER TABLE "RecurringExpense" ADD COLUMN "effectiveFrom" DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE "RecurringExpense" ALTER COLUMN "effectiveFrom" DROP DEFAULT;

-- Invariants the application relies on, enforced for every writer.
ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_amount_sign" CHECK (("type" = 'ADJUSTMENT' AND "amount" <> 0) OR "amount" > 0),
  ADD CONSTRAINT "Transaction_transfer_accounts" CHECK (("type" = 'TRANSFER') = ("toAccountId" IS NOT NULL) AND "toAccountId" IS DISTINCT FROM "accountId"),
  ADD CONSTRAINT "Transaction_refund_original" CHECK (("type" = 'REFUND') = ("originalTransactionId" IS NOT NULL));
ALTER TABLE "IncomeSource" ADD CONSTRAINT "IncomeSource_amount" CHECK ("amount" > 0), ADD CONSTRAINT "IncomeSource_reliability" CHECK ("reliabilityPercent" BETWEEN 0 AND 100);
ALTER TABLE "RecurringExpense" ADD CONSTRAINT "RecurringExpense_amount" CHECK ("amount" > 0);
ALTER TABLE "FinancialObligation" ADD CONSTRAINT "FinancialObligation_amount" CHECK ("amount" > 0);
ALTER TABLE "MonthlyBudget" ADD CONSTRAINT "MonthlyBudget_amount" CHECK ("amount" >= 0);
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_price" CHECK ("price" > 0);
ALTER TABLE "SavingsGoal" ADD CONSTRAINT "SavingsGoal_amounts" CHECK ("targetAmount" > 0 AND "monthlyContribution" >= 0);
ALTER TABLE "SavingsContribution" ADD CONSTRAINT "SavingsContribution_amount" CHECK ("amount" <> 0);
ALTER TABLE "FinancialProfile" ADD CONSTRAINT "FinancialProfile_ranges" CHECK ("reserveValue" >= 0 AND "allocationPercent" BETWEEN 0 AND 100);

-- An income occurrence can be recorded once while its transaction is live.
CREATE UNIQUE INDEX "Transaction_income_occurrence" ON "Transaction" ("incomeSourceId", "incomeOccurrenceDate") WHERE "voidedAt" IS NULL AND "incomeSourceId" IS NOT NULL;
-- One active plan per user.
CREATE UNIQUE INDEX "PurchasePlan_one_active" ON "PurchasePlan" ("userId") WHERE "isActive";
