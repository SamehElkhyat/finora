import type { ISODate, MonthKey, Schedule } from './dates.js';

export type ReserveMode = 'FIXED' | 'MONTHS_OF_ESSENTIALS';
export type TrackingMode = 'BILL' | 'ENVELOPE';
export type Classification = 'ESSENTIAL' | 'IMPORTANT' | 'LUXURY';
export type GoalType = 'EMERGENCY_FUND' | 'PURCHASE' | 'OTHER';

export interface EngineAccount {
  id: string;
  balance: string;
  /** False for savings pots: they back the reserve and goals but never count as spendable cash. */
  isSpendable: boolean;
}
export interface EngineIncomeSource extends Schedule {
  id: string;
  name: string;
  amount: string;
  isConfirmed: boolean;
  /** Share of the amount that projections may count on (0–100). */
  reliabilityPercent: number;
  /** Occurrence dates that already have a recorded income transaction. */
  receivedDates: ISODate[];
}
/** A dated obligation. Rules with BILL tracking are materialised into these near their due date. */
export interface EngineBill {
  id: string;
  ruleId: string | null;
  name: string;
  amount: string;
  paidAmount: string;
  dueDate: ISODate;
  status: 'PENDING' | 'PAID' | 'SKIPPED';
  isEssential: boolean;
  isDebt: boolean;
}
export interface EngineRule extends Schedule {
  id: string;
  name: string;
  amount: string;
  categoryId: string;
  isEssential: boolean;
  isDebt: boolean;
  /** BILL: paid at once on its due date. ENVELOPE: used up gradually by spending in its category. */
  tracking: TrackingMode;
}
export interface EngineGoal {
  id: string;
  name: string;
  type: GoalType;
  targetAmount: string;
  savedAmount: string;
  targetDate: ISODate | null;
  monthlyContribution: string;
  contributedThisMonth: string;
  /** 1 is the highest priority. */
  priority: number;
}
export interface CommittedPurchase {
  itemId: string;
  name: string;
  amount: string;
  month: MonthKey;
}
export interface EngineSettings {
  reserveMode: ReserveMode;
  /** An amount for FIXED, a number of months for MONTHS_OF_ESSENTIALS. */
  reserveValue: string;
  /** Share of each future month's surplus that purchases may use (0–100). */
  allocationPercent: number;
}
export interface EngineInput {
  today: ISODate;
  currency: string;
  accounts: EngineAccount[];
  incomeSources: EngineIncomeSource[];
  /** Income transactions recorded this month, whether or not they match a source. */
  receivedIncomeThisMonth: string;
  bills: EngineBill[];
  rules: EngineRule[];
  /** Net expense this month by category, excluding transactions that paid a bill. */
  envelopeSpending: Record<string, string>;
  goals: EngineGoal[];
  committedPurchases: CommittedPurchase[];
  settings: EngineSettings;
}

export interface EngineWishlistItem {
  id: string;
  name: string;
  price: string;
  classification: Classification;
  necessity: number;
  urgency: number;
  personalImportance: number;
  postponementImpact: number;
  /** Replaces the computed score when set. */
  priorityOverride: number | null;
  neededBy: ISODate | null;
  /** Expected monthly price change in percent; may be negative. */
  monthlyPriceChangePercent: number;
  linkedGoalId: string | null;
}

/** A statement the UI can translate. Rendered by `renderMessage`. */
export interface Message {
  code: string;
  params: Record<string, string | number>;
}
