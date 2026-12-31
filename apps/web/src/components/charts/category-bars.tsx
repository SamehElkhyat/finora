'use client';
import type { CategoryDto } from '@finora/contracts';
import { useFormat } from '@/lib/hooks';

/** Ranked spending. One hue, because length carries the value and the labels carry the identity. */
export function CategoryBars({ rows, limit = 8 }: { rows: { category: CategoryDto; amount: string }[]; limit?: number }) {
  const { category, money, percent } = useFormat();
  const shown = rows.filter((r) => Number(r.amount) > 0).slice(0, limit);
  const total = rows.reduce((sum, r) => sum + Math.max(0, Number(r.amount)), 0);
  const largest = Math.max(...shown.map((r) => Number(r.amount)));
  return (
    <ul className="grid gap-3">{shown.map((r) => (
      <li key={r.category.id}><div className="mb-1 flex items-baseline justify-between gap-3 text-sm"><span className="truncate">{category(r.category)}</span><span className="text-muted"><span className="money text-foreground">{money(r.amount)}</span> · <span className="nums">{percent(Number(r.amount) / total)}</span></span></div>
        <div aria-hidden className="h-2"><div className="h-full rounded-e-[4px] bg-(--chart-1)" style={{ width: `${(Number(r.amount) / largest) * 100}%` }} /></div></li>))}</ul>
  );
}
