'use client';
import { adjustmentSchema, simulationSchema, type AdjustmentInput, type SimulationDto } from '@finora/contracts';
import { addMonths, monthOf } from '@finora/financial-domain';
import { FlaskConical, Trash2, TriangleAlert, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { ChartFrame, LinePlot } from '@/components/charts';
import { Form, MoneyField, SelectField, TextField } from '@/components/form/form';
import { Card, EmptyState, Loaded, PageHeader } from '@/components/ui/display';
import { ConfirmDialog } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction, useFormat, useToday } from '@/lib/hooks';
import { useSimulations, useWishlist } from '@/lib/queries';

const KINDS = ['PURCHASE', 'ONE_OFF_EXPENSE', 'INCOME_CHANGE', 'EXPENSE_CHANGE', 'EXTRA_SAVING', 'POSTPONE_ITEM'] as const;
type Kind = (typeof KINDS)[number];
const MAX_COMPARED = 3;

export function SimulatorPage() {
  const t = useTranslations('simulator');
  const common = useTranslations('common');
  const query = useSimulations();
  const { number } = useFormat();
  const [selected, setSelected] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState<SimulationDto | null>(null);
  const remove = useAction((id: string) => api.delete(`/simulations/${id}`), { success: t('deleted'), onSuccess: () => { setSelected((ids) => ids?.filter((id) => id !== deleting?.id) ?? null); setDeleting(null); } });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <div className="grid items-start gap-5 xl:grid-cols-[23rem_minmax(0,1fr)]">
        <Builder onCreated={(id) => setSelected((ids) => [id, ...(ids ?? [])].slice(0, MAX_COMPARED))} />
        <Loaded query={query}>{(all) => {
          const ids = selected ?? all.slice(0, 1).map((s) => s.id);
          const shown = all.filter((s) => ids.includes(s.id));
          const toggle = (id: string) => setSelected(ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids].slice(0, MAX_COMPARED));
          if (!all.length) return <div className="card"><EmptyState icon={FlaskConical} title={t('emptyTitle')} body={t('emptyBody')} /></div>;
          return (
            <div className="grid min-w-0 gap-5">
              <Card title={t('saved')} description={t('savedBody', { max: number(MAX_COMPARED) })}><ul className="flex flex-wrap gap-2">{all.map((s) => <li key={s.id} className={cn('flex items-center rounded-lg border', ids.includes(s.id) && 'border-primary bg-primary/12')}><button type="button" aria-pressed={ids.includes(s.id)} onClick={() => toggle(s.id)} className="press px-3 py-1.5 text-sm">{s.name}</button><button type="button" aria-label={common('deleteNamed', { name: s.name })} onClick={() => setDeleting(s)} className="press p-2 text-muted hover:text-danger"><Trash2 className="size-3.5" /></button></li>)}</ul></Card>
              {shown.length > 0 && <Comparison scenarios={shown} />}
            </div>);
        }}</Loaded>
      </div>
      <ConfirmDialog open={deleting !== null} onOpenChange={() => setDeleting(null)} title={t('deleteTitle')} body={t('deleteBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (deleting) remove.mutate(deleting.id); }} />
    </>
  );
}

function Builder({ onCreated }: { onCreated: (id: string) => void }) {
  const t = useTranslations('simulator');
  const itemId = useSearchParams().get('item');
  const [kind, setKind] = useState<Kind>('PURCHASE');
  const [changes, setChanges] = useState<AdjustmentInput[]>([]);
  const [round, setRound] = useState(0);
  const describe = useDescribe();
  const wishlist = useWishlist('all');
  const run = useAction((body: unknown) => api.post<SimulationDto>('/simulations', body), { silent: true, success: t('ran'), onSuccess: (created) => { onCreated(created.id); setChanges([]); } });
  return (
    <Card title={t('build')} description={t('buildBody')}>
      <label className="grid gap-1.5 text-sm font-medium">{t('change')}<select className="field font-normal" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}</select></label>
      <div className="mt-4"><Loaded query={wishlist}>{(items) => <ChangeForm key={`${kind}${round}`} kind={kind} preselected={round === 0 ? itemId : null} items={items.filter((i) => i.status !== 'PURCHASED').map((i) => ({ id: i.id, name: i.name, price: i.price }))} onAdd={(change) => { setChanges([...changes, change]); setRound(round + 1); }} />}</Loaded></div>
      {changes.length > 0 && (
        <div className="mt-5 border-t pt-5">
          <ul className="mb-4 grid gap-2">{changes.map((c, i) => <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-raised/60 px-3 py-2 text-sm"><span>{describe(c, wishlist.data ?? [])}</span><button type="button" aria-label={t('removeChange')} className="press p-1 text-muted hover:text-foreground" onClick={() => setChanges(changes.filter((_, at) => at !== i))}><X className="size-4" /></button></li>)}</ul>
          <Form key={changes.length} schema={simulationSchema} submit={t('run')} defaults={{ name: describe(changes[0] as AdjustmentInput, wishlist.data ?? []).slice(0, 120), adjustments: changes }} onSubmit={(body) => run.mutateAsync(body)}><TextField name="name" label={t('name')} /></Form>
        </div>)}
    </Card>
  );
}
interface ItemOption { id: string; name: string; price: string }
function useDescribe() {
  const t = useTranslations('simulator');
  const { money, month } = useFormat();
  const current = monthOf(useToday());
  return (c: AdjustmentInput, items: { id: string; name: string }[]) => {
    const when = c.type === 'EXTRA_SAVING' ? '' : c.monthOffset === 0 ? t('nowInline') : month(addMonths(current, c.monthOffset ?? 0));
    switch (c.type) {
      case 'PURCHASE': case 'ONE_OFF_EXPENSE': return t(`describe.${c.type}`, { name: c.name, amount: money(c.amount), when });
      case 'INCOME_CHANGE': case 'EXPENSE_CHANGE': return t(`describe.${c.type}`, { amount: money(c.monthlyDelta), when });
      case 'EXTRA_SAVING': return t('describe.EXTRA_SAVING', { amount: money(c.monthlyAmount) });
      case 'POSTPONE_ITEM': return t('describe.POSTPONE_ITEM', { name: items.find((i) => i.id === c.wishlistItemId)?.name ?? '', when });
    }
  };
}
function FromWishlist({ items }: { items: ItemOption[] }) {
  const t = useTranslations('simulator');
  const { setValue, watch } = useFormContext();
  return (
    <label className="grid gap-1.5 text-sm font-medium">{t('item')}<select className="field font-normal" value={(watch('wishlistItemId') as string | null) ?? ''} onChange={(e) => {
      const item = items.find((i) => i.id === e.target.value);
      setValue('wishlistItemId', item?.id ?? null);
      if (item) { setValue('name', item.name); setValue('amount', item.price); }
    }}><option value="">{t('somethingElse')}</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
  );
}
function ChangeForm({ kind, items, preselected, onAdd }: { kind: Kind; items: ItemOption[]; preselected: string | null; onAdd: (change: AdjustmentInput) => void }) {
  const t = useTranslations('simulator');
  const { month } = useFormat();
  const current = monthOf(useToday());
  const item = items.find((i) => i.id === preselected);
  const when = <SelectField name="monthOffset" label={t('when')} numeric options={Array.from({ length: 12 }, (_, i) => ({ value: String(i), label: i === 0 ? t('now') : month(addMonths(current, i)) }))} />;
  if (kind === 'POSTPONE_ITEM' && !items.length) return <p className="text-sm text-muted">{t('noItems')}</p>;
  const defaults = {
    PURCHASE: { type: 'PURCHASE' as const, name: item?.name ?? '', amount: item?.price ?? '', monthOffset: 0, wishlistItemId: item?.id ?? null }, ONE_OFF_EXPENSE: { type: 'ONE_OFF_EXPENSE' as const, name: '', amount: '', monthOffset: 0 },
    INCOME_CHANGE: { type: 'INCOME_CHANGE' as const, monthlyDelta: '', monthOffset: 0 }, EXPENSE_CHANGE: { type: 'EXPENSE_CHANGE' as const, monthlyDelta: '', monthOffset: 0 },
    EXTRA_SAVING: { type: 'EXTRA_SAVING' as const, monthlyAmount: '' }, POSTPONE_ITEM: { type: 'POSTPONE_ITEM' as const, wishlistItemId: items[0]?.id ?? '', monthOffset: 3 },
  }[kind];
  return (
    <Form schema={adjustmentSchema} defaults={defaults} submit={t('addChange')} onSubmit={(change) => { onAdd(change); return Promise.resolve(); }}>
      {kind === 'PURCHASE' && items.length > 0 && <FromWishlist items={items} />}
      {(kind === 'PURCHASE' || kind === 'ONE_OFF_EXPENSE') && <><TextField name="name" label={t('what')} /><MoneyField name="amount" label={t('amount')} />{when}</>}
      {(kind === 'INCOME_CHANGE' || kind === 'EXPENSE_CHANGE') && <><MoneyField name="monthlyDelta" label={t('monthlyDelta')} hint={t('deltaHint')} />{when}</>}
      {kind === 'EXTRA_SAVING' && <MoneyField name="monthlyAmount" label={t('monthlyAmount')} />}
      {kind === 'POSTPONE_ITEM' && <><SelectField name="wishlistItemId" label={t('item')} options={items.map((i) => ({ value: i.id, label: i.name }))} />{when}</>}
    </Form>
  );
}

const COLORS = ['var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'];
function Comparison({ scenarios }: { scenarios: SimulationDto[] }) {
  const t = useTranslations('simulator');
  const { money, month, signed, message, date } = useFormat();
  const baseline = scenarios[0]?.outcome.baseline;
  if (!baseline) return null;
  const last = (months: { endBalance: string }[]) => months.at(-1)?.endBalance ?? '0';
  const rows = [
    { label: t('safe'), base: baseline.position.safeToSpend.amount, pick: (s: SimulationDto) => [s.outcome.simulated.position.safeToSpend.amount, s.outcome.difference.safeToSpend] },
    { label: t('endOfMonth'), base: baseline.position.projectedEndOfMonth, pick: (s: SimulationDto) => [s.outcome.simulated.position.projectedEndOfMonth, s.outcome.difference.projectedEndOfMonth] },
    { label: t('inYear'), base: last(baseline.months), pick: (s: SimulationDto) => [last(s.outcome.simulated.months), s.outcome.difference.balanceAtHorizon] },
  ];
  const series = [{ key: 'base', label: t('today'), color: 'var(--chart-1)' }, ...scenarios.map((s, i) => ({ key: s.id, label: s.name, color: COLORS[i] ?? 'var(--chart-5)' }))];
  const data = baseline.months.map((m, i) => ({ label: month(m.month, 'short'), base: Number(m.endBalance), ...Object.fromEntries(scenarios.map((s) => [s.id, Number(s.outcome.simulated.months[i]?.endBalance ?? 0)])) }));
  return (
    <>
      <Card title={t('sideBySide')}>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><td className="py-2" /><th scope="col" className="px-3 py-2 text-end font-medium">{t('today')}</th>{scenarios.map((s) => <th key={s.id} scope="col" className="max-w-52 px-3 py-2 text-end font-medium">{s.name}</th>)}</tr></thead>
          <tbody className="divide-y">{rows.map((row) => <tr key={row.label}><th scope="row" className="py-3 text-start font-normal text-muted">{row.label}</th><td className="px-3 py-3 text-end"><span className="money">{money(row.base)}</span></td>{scenarios.map((s) => { const [value = '0', diff = '0'] = row.pick(s); return <td key={s.id} className="px-3 py-3 text-end"><span className={cn('money block font-medium', Number(value) < 0 && 'text-danger')}>{money(value)}</span><span className="money text-xs text-muted">{Number(diff) === 0 ? t('same') : signed(diff)}</span></td>; })}</tr>)}</tbody></table></div>
        <p className="mt-3 text-xs text-muted">{t('snapshot', { date: date(scenarios[0]?.createdAt ?? '') })}</p>
      </Card>
      <ChartFrame title={t('chart')} description={t('chartBody')} series={series} columns={[t('month'), ...series.map((s) => s.label)]} rows={baseline.months.map((m, i) => [month(m.month), money(m.endBalance), ...scenarios.map((s) => money(s.outcome.simulated.months[i]?.endBalance ?? '0'))])}><LinePlot series={series} data={data} height={280} /></ChartFrame>
      <div className="grid gap-5 lg:grid-cols-2">{scenarios.map((s) => {
        const { risks, planChanges, goalChanges } = s.outcome;
        const moved = [...planChanges, ...goalChanges];
        const when = (m: string | null) => (m ? month(m) : t('notScheduled'));
        return (
          <Card key={s.id} title={s.name}>
            {risks.length > 0 ? <ul className="grid gap-2 text-sm">{risks.map((r) => <li key={r.code} className="flex gap-2.5"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />{message(r)}</li>)}</ul> : <p className="text-sm text-muted">{t('noRisks')}</p>}
            {moved.length > 0 && <div className="mt-4 border-t pt-4"><p className="mb-2 text-sm font-medium">{t('moved')}</p><ul className="grid gap-1.5 text-sm text-muted">{moved.map((c) => <li key={'itemId' in c ? c.itemId : c.goalId}><span className="text-foreground">{c.name}</span>: {t('fromTo', { from: when(c.from), to: when(c.to) })}</li>)}</ul></div>}
          </Card>);
      })}</div>
    </>
  );
}
