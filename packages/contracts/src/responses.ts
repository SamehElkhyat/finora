import type {
  Classification, FinancialPosition, Frequency, FundingStep, GoalProjection, HealthIndicator, InsightKind, InsightSeverity, Locale, Message, MonthKey,
  PlanAlternative, PlannedItem, PriorityWeights, PurchaseAction, PurchaseEvaluation, PurchasePlanResult, ReserveMode, SimulationOutcome, TrackingMode,
} from '@finora/financial-domain';

export interface PreferencesDto {
  locale: Locale; theme: 'dark' | 'light' | 'system'; notificationFrequency: 'DAILY' | 'WEEKLY' | 'OFF'; mutedNotifications: string[];
  aiEnabled: boolean; priorityWeights: PriorityWeights;
}
export interface UserDto {
  id: string; email: string; fullName: string; timezone: string; emailVerified: boolean; onboarded: boolean; currency: string; today: string; preferences: PreferencesDto;
}
export interface SessionDto { id: string; userAgent: string | null; createdAt: string; lastUsedAt: string; isCurrent: boolean }
export interface ProfileDto {
  currency: string; incomeStability: 'STABLE' | 'VARIABLE' | 'IRREGULAR'; reserveMode: ReserveMode; reserveValue: string; allocationPercent: number;
  completeness: { percent: number; missing: ('income' | 'balance' | 'expenses' | 'reserve' | 'goal' | 'budget')[] };
}
export interface AccountDto { id: string; name: string; type: 'CASH' | 'BANK' | 'SAVINGS' | 'OTHER'; currency: string; balance: string; isSpendable: boolean; isArchived: boolean }
export interface CategoryDto { id: string; key: string | null; name: string; kind: 'INCOME' | 'EXPENSE'; isEssential: boolean; isDebt: boolean }
export interface ScheduleDto { frequency: Frequency; intervalDays: number | null; startDate: string; endDate: string | null }
export interface IncomeSourceDto extends ScheduleDto {
  id: string; name: string; amount: string; isConfirmed: boolean; reliabilityPercent: number; isActive: boolean;
  /** Oldest occurrence that has no recorded income yet. */
  nextDate: string | null;
}
export interface TransactionDto {
  id: string; type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'REFUND' | 'ADJUSTMENT'; amount: string; currency: string; date: string; description: string; notes: string | null;
  account: { id: string; name: string }; toAccount: { id: string; name: string } | null; category: CategoryDto | null;
  refundedAmount: string; originalTransactionId: string | null; source: 'MANUAL' | 'OBLIGATION' | 'INCOME' | 'PURCHASE';
}
export interface RecurringExpenseDto extends ScheduleDto {
  id: string; name: string; amount: string; category: CategoryDto; isEssential: boolean; priority: number; tracking: TrackingMode; isActive: boolean; notes: string | null;
  nextDate: string | null;
  /** Net spending in the category this month; only for envelopes. */
  spentThisMonth: string | null;
}
export interface ObligationDto {
  id: string; name: string; amount: string; paidAmount: string; dueDate: string; status: 'PENDING' | 'PAID' | 'SKIPPED'; isOverdue: boolean; isEssential: boolean;
  priority: number; category: CategoryDto; recurringExpenseId: string | null; notes: string | null;
}
export interface BudgetDto {
  month: MonthKey; lines: { category: CategoryDto; amount: string; spent: string }[]; unbudgeted: { category: CategoryDto; spent: string }[];
  totals: { budgeted: string; spent: string; essentialBudgeted: string; discretionaryBudgeted: string; discretionarySpent: string };
}
export type WishlistStatus = 'ACTIVE' | 'PLANNED' | 'DEFERRED' | 'PURCHASED';
export interface WishlistItemDto {
  id: string; name: string; description: string | null; price: string; currency: string; category: CategoryDto | null; classification: Classification;
  necessity: number; urgency: number; personalImportance: number; postponementImpact: number; priorityOverride: number | null; neededBy: string | null;
  monthlyPriceChangePercent: number; productUrl: string | null; imageUrl: string | null; notes: string | null; status: WishlistStatus;
  linkedGoalId: string | null; plannedMonth: MonthKey | null; evaluation: PurchaseEvaluation | null;
  purchase: { amount: string; date: string } | null; updatedAt: string;
}
export interface PlanItemDto extends PlannedItem {
  id: string; classification: Classification; decision: 'SUGGESTED' | 'ACCEPTED' | 'REJECTED'; isLocked: boolean; isUserMonth: boolean; monthlyLimit: string | null;
}
export interface PurchasePlanDto {
  id: string; generatedAt: string; currency: string;
  /** True when finances changed after the plan was calculated. */
  isStale: boolean;
  items: PlanItemDto[]; months: PurchasePlanResult['months'];
}
export interface SavingsGoalDto {
  id: string; name: string; type: 'EMERGENCY_FUND' | 'PURCHASE' | 'OTHER'; targetAmount: string; savedAmount: string; targetDate: string | null; monthlyContribution: string;
  priority: number; status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED'; wishlistItem: { id: string; name: string } | null; projection: GoalProjection | null;
}
export interface ContributionDto { id: string; amount: string; date: string; notes: string | null }
export interface OverviewDto {
  position: FinancialPosition; health: HealthIndicator[];
  month: { income: string; expenses: string; essential: string; discretionary: string; budgeted: string; budgetRemaining: string | null };
  categories: { category: CategoryDto; amount: string }[];
  upcoming: ObligationDto[];
  goals: SavingsGoalDto[];
  nextPurchases: PlanItemDto[];
  recommendation: Message & { action: PurchaseAction | null; itemName: string | null };
  insights: InsightDto[];
  forecast: { month: MonthKey; income: string; obligations: string; contributions: string; endBalance: string; free: string; purchaseCapacity: string }[];
  excludedCurrencies: string[];
}
export interface SimulationDto { id: string; name: string; createdAt: string; currency: string; adjustments: unknown[]; outcome: SimulationOutcome }
export interface InsightDto extends Message { id: string; kind: InsightKind; severity: InsightSeverity; createdAt: string }
export interface NotificationDto extends Message { id: string; type: string; readAt: string | null; createdAt: string }

export interface FinancialAdvisorResponse {
  message: string;
  recommendationType: 'BUY' | 'SAVE' | 'POSTPONE' | 'RECONSIDER' | 'OPTIMIZE';
  /** 0–1. */
  confidence: number;
  /** Always filled in by the server from the financial engine, never by the model. Display only. */
  financialImpact: { currentBalance: number; projectedBalance: number; safeToSpend: number };
  reasoning: string[];
  suggestedActions: { title: string; description: string; actionType: AdvisorActionType }[];
  warnings: string[];
}
export const ADVISOR_ACTIONS = ['OPEN_WISHLIST', 'OPEN_PLAN', 'OPEN_SIMULATOR', 'OPEN_GOALS', 'OPEN_BUDGET', 'OPEN_EXPENSES', 'CONFIRM_DRAFT'] as const;
export type AdvisorActionType = (typeof ADVISOR_ACTIONS)[number];
export interface AdvisorDraftDto { id: string; status: 'PENDING' | 'CONFIRMED' | 'DISMISSED'; name: string; price: string; classification: Classification }
export interface AdvisorMessageDto {
  id: string; role: 'USER' | 'ASSISTANT'; content: string; response: FinancialAdvisorResponse | null;
  /** AI: written by the model. RULES: produced by the engine without a model. */
  source: 'AI' | 'RULES' | null; draft: AdvisorDraftDto | null; createdAt: string;
}
export interface AdvisorConversationDto { id: string; title: string; updatedAt: string; messages?: AdvisorMessageDto[] }
export interface AdvisorStatusDto { aiConfigured: boolean; aiEnabled: boolean }

export interface ReportMonth { month: MonthKey; income: string; expenses: string; essential: string; discretionary: string; net: string; saved: string; budgeted: string; budgetSpent: string; planned: string; purchased: string }
export interface ReportDto {
  currency: string; from: MonthKey; to: MonthKey; months: ReportMonth[]; categories: { category: CategoryDto; amount: string }[];
  totals: { income: string; expenses: string; net: string; saved: string };
  purchases: { name: string; planned: string; actual: string; plannedMonth: MonthKey | null; date: string }[];
}
export interface MonthlyReportDto extends ReportMonth { currency: string; closingBalance: string; previous: ReportMonth; categories: ReportDto['categories'] }
export type { FundingStep, PlanAlternative };
