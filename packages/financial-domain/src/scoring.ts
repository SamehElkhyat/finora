import { daysBetween, type ISODate } from './dates.js';
import type { EngineWishlistItem } from './types.js';

export interface PriorityWeights {
  necessity: number;
  urgency: number;
  personalImportance: number;
  postponementImpact: number;
  deadline: number;
}
/** Starting model only. Users can change every weight; see docs/financial-engine.md. */
export const DEFAULT_WEIGHTS: PriorityWeights = {
  necessity: 0.3, urgency: 0.25, personalImportance: 0.15, postponementImpact: 0.15, deadline: 0.15,
};
/** A deadline this far away (or further) adds nothing to the score. */
export const DEADLINE_WINDOW_DAYS = 180;

export function deadlineRelevance(neededBy: ISODate | null, today: ISODate): number {
  if (!neededBy) return 0;
  const days = daysBetween(today, neededBy);
  if (days <= 0) return 100;
  return Math.max(0, Math.round(100 * (1 - days / DEADLINE_WINDOW_DAYS)));
}

export interface PriorityScore {
  score: number;
  isOverridden: boolean;
  parts: { factor: keyof PriorityWeights; value: number; weight: number; points: number }[];
}
const clampScore = (value: number) => Math.min(100, Math.max(0, value));

export function scorePriority(item: EngineWishlistItem, today: ISODate, weights: PriorityWeights = DEFAULT_WEIGHTS): PriorityScore {
  const values: Record<keyof PriorityWeights, number> = {
    necessity: item.necessity, urgency: item.urgency, personalImportance: item.personalImportance,
    postponementImpact: item.postponementImpact, deadline: deadlineRelevance(item.neededBy, today),
  };
  const factors = Object.keys(values) as (keyof PriorityWeights)[];
  const totalWeight = factors.reduce((total, factor) => total + Math.max(0, weights[factor]), 0);
  // All-zero weights would make every item equal to 0; fall back to the documented defaults.
  const active = totalWeight > 0 ? weights : DEFAULT_WEIGHTS;
  const divisor = totalWeight > 0 ? totalWeight : 1;
  const parts = factors.map((factor) => {
    const value = clampScore(values[factor]);
    const weight = Math.max(0, active[factor]) / divisor;
    return { factor, value, weight: Number(weight.toFixed(4)), points: Number((value * weight).toFixed(2)) };
  });
  const computed = Math.round(parts.reduce((total, part) => total + part.value * part.weight, 0));
  const isOverridden = item.priorityOverride !== null;
  return { score: isOverridden ? clampScore(item.priorityOverride as number) : clampScore(computed), isOverridden, parts };
}
