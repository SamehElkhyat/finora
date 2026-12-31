import type { Classification, GoalFeasibility, IndicatorStatus, PlanStatus, PurchaseAction } from '@finora/financial-domain';
import type { Tone } from '@/components/ui/display';

export const ACTION_TONE: Record<PurchaseAction, Tone> = { BUY_NOW: 'good', BUY_THIS_MONTH: 'good', PLAN_NEXT_MONTH: 'info', SAVE_FIRST: 'info', POSTPONE: 'warn', FIND_CHEAPER_ALTERNATIVE: 'warn', NOT_RECOMMENDED: 'bad' };
export const CLASS_TONE: Record<Classification, Tone> = { ESSENTIAL: 'info', IMPORTANT: 'neutral', LUXURY: 'accent' };
export const PLAN_TONE: Record<PlanStatus, Tone> = { SCHEDULED: 'info', CONFLICT: 'bad', UNSCHEDULED: 'warn', REJECTED: 'neutral' };
export const GOAL_TONE: Record<GoalFeasibility, Tone> = { COMPLETED: 'good', ON_TRACK: 'good', BEHIND: 'warn', UNREALISTIC: 'bad', NO_CONTRIBUTION: 'neutral' };
export const HEALTH_TONE: Record<IndicatorStatus, Tone> = { GOOD: 'good', WATCH: 'warn', RISK: 'bad', UNKNOWN: 'neutral' };
