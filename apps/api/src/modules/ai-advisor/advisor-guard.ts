import { ADVISOR_ACTIONS, type FinancialAdvisorResponse } from '@finora/contracts';
import { z } from 'zod';

/** What the model must return. `financialImpact` is missing on purpose: the server fills it in. */
export const modelAnswerSchema = z.object({
  message: z.string(),
  recommendationType: z.enum(['BUY', 'SAVE', 'POSTPONE', 'RECONSIDER', 'OPTIMIZE']),
  confidence: z.number().describe('Between 0 and 1'),
  reasoning: z.array(z.string()),
  suggestedActions: z.array(z.object({ title: z.string(), description: z.string(), actionType: z.enum(ADVISOR_ACTIONS) })),
  warnings: z.array(z.string()),
});
export const answerJsonSchema: Record<string, unknown> = (() => {
  const { $schema: _, ...schema } = z.toJSONSchema(modelAnswerSchema) as Record<string, unknown>;
  return schema;
})();

const ARABIC_ZERO = 0x0660;
const toLatinDigits = (text: string) => text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - ARABIC_ZERO)).replace(/\u066C/g, ',').replace(/\u066B/g, '.');
/** Below this, numbers are usually counts, percentages, days or scores rather than money. */
const MIN_CHECKED = 100;
const isYear = (value: number) => Number.isInteger(value) && value >= 2000 && value <= 2100;

export function numbersIn(text: string): number[] {
  return (toLatinDigits(text).match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? []).map((match) => Number(match.replaceAll(',', '')));
}

/**
 * Finds amounts the model mentions that appear neither in engine results nor in what the user wrote.
 * Rounding to a whole unit is accepted. Anything else means the model did its own arithmetic.
 */
export function ungroundedAmounts(answer: Pick<FinancialAdvisorResponse, 'message' | 'reasoning' | 'warnings' | 'suggestedActions'>, sources: string[]): number[] {
  const known = new Set(sources.flatMap(numbersIn).flatMap((n) => [n, Math.round(n), Math.floor(n)]));
  const text = [answer.message, ...answer.reasoning, ...answer.warnings, ...answer.suggestedActions.flatMap((a) => [a.title, a.description])].join('\n');
  return numbersIn(text).filter((n) => n >= MIN_CHECKED && !isYear(n) && !known.has(n));
}
