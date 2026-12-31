'use client';
import type { BudgetDto } from '@finora/contracts';
import { addMonths, monthOf } from '@finora/financial-domain';
import { Copy, Pencil, Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { normaliseAmount } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Badge, Card, EmptyState, Loaded, Meter, PageHeader, Stat } from '@/components/ui/display';
import { Dialog } from '@/components/ui/overlay';
import { api, ApiRequestError } from '@/lib/api';
import { useAction, useFormat, useToday } from '@/lib/hooks';
import { useBudget, useCategories } from '@/lib/queries';
import { IncomeSection } from './income-section';
import { MonthNav } from './month-nav';

/** Percentage for the bar only; every amount shown comes from the API. */
const used = (spent: string, limit: string) => (Number(limit) > 0 ? (Number(spent) / Number(limit)) * 100 : Number(spent) > 0 ? 101 : 0);

export function BudgetPage() {
  const t = useTranslations('budget');
  const today = useToday();
  const [chosen, setChosen] = useState<string | null>(null);
  const month = chosen ?? monthOf(today);
  const query = useBudget(month);
  const [editing, setEditing] = useState(false);
  const copy = useAction(() => api.post('/budgets/copy-previous', { month }), { success: t('copied') });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><MonthNav month={month} onChange={setChosen} /></PageHeader>
      <div className="grid gap-5">
        <Loaded query={query}>{(budget) => <BudgetView budget={budget} onEdit={() => setEditing(true)} onCopy={() => copy.mutate()} copying={copy.isPending} />}</Loaded>
        <IncomeSection />
      </div>
      {editing && query.data && <BudgetEditor budget={query.data} month={month} onClose={() => setEditing(false)} />}
    </>
  );
}
function BudgetView({ budget, onEdit, onCopy, copying }: { budget: BudgetDto; onEdit: () => void; onCopy: () => void; copying: boolean }) {
  const t = useTranslations('budget');
  const { money, category, percent, month } = useFormat();
  const { totals } = budget;
  if (!budget.lines.length) {
    return (
      <Card><EmptyState icon={Wallet} title={t('emptyTitle')} body={t('emptyBody')}><div className="flex flex-wrap justify-center gap-2"><Button onClick={onEdit}>{t('create')}</Button><Button variant="secondary" loading={copying} onClick={onCopy}><Copy />{t('copy', { month: month(addMonths(budget.month, -1)) })}</Button></div></EmptyState></Card>
    );
  }
  return (
    <Card title={t('limits')} action={<Button size="sm" variant="secondary" onClick={onEdit}><Pencil />{t('edit')}</Button>}>
      <div className="mb-6 grid grid-cols-2 gap-5 border-b pb-5 lg:grid-cols-4"><Stat label={t('budgeted')} value={money(totals.budgeted)} /><Stat label={t('spent')} value={money(totals.spent)} /><Stat label={t('essential')} value={money(totals.essentialBudgeted)} /><Stat label={t('optional')} value={money(totals.discretionarySpent)} hint={t('ofLimit', { amount: money(totals.discretionaryBudgeted) })} /></div>
      <ul className="grid gap-x-10 gap-y-5 md:grid-cols-2">{budget.lines.map((line) => {
        const value = used(line.spent, line.amount);
        return (
          <li key={line.category.id}><div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{category(line.category)} {value > 100 && <Badge tone="bad">{t('over')}</Badge>}</span><span className="text-muted"><span className="money text-foreground">{money(line.spent)}</span> {t('ofLimit', { amount: money(line.amount) })}</span></div>
            <Meter value={value} tone={value > 100 ? 'bad' : value >= 85 ? 'warn' : 'info'} label={`${category(line.category)}: ${percent(value / 100)}`} /></li>);
      })}</ul>
      {budget.unbudgeted.length > 0 && <div className="mt-6 border-t pt-4"><p className="mb-2 text-sm font-medium">{t('unbudgeted')}</p><ul className="flex flex-wrap gap-2">{budget.unbudgeted.map((u) => <li key={u.category.id}><Badge tone="warn">{category(u.category)} · <span className="money">{money(u.spent)}</span></Badge></li>)}</ul></div>}
    </Card>
  );
}
function BudgetEditor({ budget, month, onClose }: { budget: BudgetDto; month: string; onClose: () => void }) {
  const t = useTranslations('budget');
  const common = useTranslations('common');
  const validation = useTranslations('validation');
  const format = useFormat();
  const { data: categories = [] } = useCategories();
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(budget.lines.map((l) => [l.category.id, l.amount])));
  const lines = () => Object.entries(amounts).flatMap(([categoryId, raw]) => { const amount = normaliseAmount(raw); return amount === null ? [] : [{ categoryId, amount: amount as string }]; });
  const save = useAction(() => api.put('/budgets', { month, lines: lines() }), { success: t('saved'), onSuccess: onClose });
  const isInvalid = save.error instanceof ApiRequestError && save.error.code === 'VALIDATION_FAILED';
  return (
    <Dialog open onOpenChange={onClose} wide title={t('editTitle', { month: format.month(month) })} description={t('editBody')}>
      <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <div className="grid gap-6 sm:grid-cols-2">{([true, false] as const).map((isEssential) => (
          <fieldset key={String(isEssential)}><legend className="mb-3 text-sm font-medium">{isEssential ? t('essential') : t('optional')}</legend><div className="grid gap-2">{categories.filter((c) => c.kind === 'EXPENSE' && c.isEssential === isEssential).map((c) => (
            <label key={c.id} className="grid grid-cols-[1fr_9rem] items-center gap-3 text-sm">{format.category(c)}<input dir="ltr" inputMode="decimal" placeholder="0" className="field nums" value={amounts[c.id] ?? ''} onChange={(e) => setAmounts({ ...amounts, [c.id]: e.target.value })} /></label>))}</div></fieldset>))}</div>
        {isInvalid && <p role="alert" className="mt-4 text-sm text-danger">{validation('amount')}</p>}
        <div className="mt-6 flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{common('cancel')}</Button><Button type="submit" loading={save.isPending}>{t('save')}</Button></div>
      </form>
    </Dialog>
  );
}
