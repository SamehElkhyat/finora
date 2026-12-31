'use client';
import { TRANSACTION_TYPES, type TransactionDto } from '@finora/contracts';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronLeft, ChevronRight, Ellipsis, Pencil, Plus, Receipt, Scale, Search, Trash2, Undo2 } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useDeferredValue, useState } from 'react';
import { useQuickAdd } from '@/components/shell/app-shell';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, Loaded, PageHeader, Skeleton } from '@/components/ui/display';
import { ConfirmDialog, Menu, MenuItem } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction, useFormat } from '@/lib/hooks';
import { useTransactions } from '@/lib/queries';
import { useAccountOptions, useCategoryOptions } from './options';
import { EditTransactionDialog, RefundDialog } from './transaction-form';

const ICONS = { INCOME: ArrowDownLeft, EXPENSE: ArrowUpRight, TRANSFER: ArrowLeftRight, REFUND: Undo2, ADJUSTMENT: Scale };
const EMPTY = { search: '', type: '', categoryId: '', accountId: '', from: '', to: '' };
const PAGE_SIZE = 20;

export function TransactionsPage() {
  const initial = useSearchParams().get('search') ?? '';
  return <TransactionList key={initial} initialSearch={initial} />;
}
function TransactionList({ initialSearch }: { initialSearch: string }) {
  const t = useTranslations('transactions');
  const types = useTranslations('enums.transactionType');
  const common = useTranslations('common');
  const quickAdd = useQuickAdd();
  const [filters, setFilters] = useState({ ...EMPTY, search: initialSearch });
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('date:desc');
  const [active, setActive] = useState<{ kind: 'edit' | 'refund' | 'delete'; row: TransactionDto } | null>(null);
  const search = useDeferredValue(filters.search);
  const [by = 'date', order = 'desc'] = sort.split(':');
  const query = useTransactions({ ...filters, search, page, pageSize: PAGE_SIZE, sort: by, order });
  const { money, date, category, number } = useFormat();
  const accounts = useAccountOptions();
  const expense = useCategoryOptions('EXPENSE');
  const income = useCategoryOptions('INCOME');
  const remove = useAction((id: string) => api.delete(`/transactions/${id}`), { success: t('deleted'), onSuccess: () => setActive(null) });
  const filter = (patch: Partial<typeof EMPTY>) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const isFiltered = Object.values(filters).some(Boolean);
  const close = () => setActive(null);
  const signed = (tx: TransactionDto) => {
    const value = Number(tx.amount);
    const out = tx.type === 'EXPENSE' || value < 0;
    const text = money(Math.abs(value), { currency: tx.currency });
    return tx.type === 'TRANSFER' ? text : `${out ? '−' : '+'}${text}`;
  };
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><Button onClick={() => quickAdd('transaction')}><Plus />{t('add')}</Button></PageHeader>
      <div className="mb-4 grid grid-cols-2 items-end gap-2 md:grid-cols-4 xl:grid-cols-7">
        <div className="relative col-span-2 xl:col-span-2"><Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted" aria-hidden /><input type="search" aria-label={t('searchLabel')} placeholder={t('searchLabel')} value={filters.search} onChange={(e) => filter({ search: e.target.value })} className="field ps-9" /></div>
        <select aria-label={t('type')} className="field" value={filters.type} onChange={(e) => filter({ type: e.target.value })}><option value="">{t('allTypes')}</option>{TRANSACTION_TYPES.map((v) => <option key={v} value={v}>{types(v)}</option>)}</select>
        <select aria-label={t('category')} className="field" value={filters.categoryId} onChange={(e) => filter({ categoryId: e.target.value })}><option value="">{t('allCategories')}</option><optgroup label={types('EXPENSE')}>{expense.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup><optgroup label={types('INCOME')}>{income.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup></select>
        <select aria-label={t('account')} className="field" value={filters.accountId} onChange={(e) => filter({ accountId: e.target.value })}><option value="">{t('allAccounts')}</option>{accounts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <label className="grid gap-1 text-xs text-muted">{t('fromDate')}<input type="date" className="field text-foreground" value={filters.from} onChange={(e) => filter({ from: e.target.value })} /></label><label className="grid gap-1 text-xs text-muted">{t('toDate')}<input type="date" className="field text-foreground" value={filters.to} onChange={(e) => filter({ to: e.target.value })} /></label>
      </div>
      <Loaded query={query} skeleton={<Skeleton className="h-96" />}>{(data) => data.items.length === 0 ? (
        <div className="card"><EmptyState icon={Receipt} title={isFiltered ? t('noMatch') : t('emptyTitle')} body={isFiltered ? t('noMatchBody') : t('emptyBody')}>{isFiltered ? <Button variant="secondary" onClick={() => filter(EMPTY)}>{t('clear')}</Button> : <Button onClick={() => quickAdd('transaction')}><Plus />{t('add')}</Button>}</EmptyState></div>
      ) : (
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5 text-sm text-muted"><span>{t('count', { count: data.total, shown: number(data.total) })}</span><select aria-label={t('sort')} className="rounded-md bg-transparent py-1 text-foreground" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>{(['date:desc', 'date:asc', 'amount:desc', 'amount:asc'] as const).map((v) => <option key={v} value={v} className="bg-surface">{t(`sorts.${v.replace(':', '_') as 'date_desc'}`)}</option>)}</select></div>
          <table className="w-full text-sm"><thead className="hidden border-b text-start text-xs text-muted md:table-header-group"><tr>{(['description', 'category', 'account', 'date'] as const).map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-start font-medium">{t(h)}</th>)}<th scope="col" className="px-4 py-2.5 text-end font-medium">{t('amount')}</th><th className="w-12"><span className="sr-only">{common('actions')}</span></th></tr></thead>
            <tbody className="divide-y">{data.items.map((tx) => {
              const Icon = ICONS[tx.type];
              const canRefund = tx.type === 'EXPENSE' && Number(tx.refundedAmount) < Number(tx.amount);
              return (
                <tr key={tx.id} className="hover:bg-raised/35">
                  <td className="px-4 py-3"><div className="flex items-center gap-3"><Icon className={cn('size-4 shrink-0', tx.type === 'INCOME' || tx.type === 'REFUND' ? 'text-success' : 'text-muted')} aria-hidden /><div className="min-w-0"><p className="line-clamp-2 font-medium break-words">{tx.description || (tx.category ? category(tx.category) : types(tx.type))}</p><p className="text-xs text-muted md:hidden">{tx.category ? `${category(tx.category)} · ` : ''}{date(tx.date)}</p>{Number(tx.refundedAmount) > 0 && <p className="text-xs text-muted">{t('refunded', { amount: money(tx.refundedAmount, { currency: tx.currency }) })}</p>}</div></div></td>
                  <td className="hidden px-4 py-3 md:table-cell">{tx.category ? category(tx.category) : <Badge>{types(tx.type)}</Badge>}</td>
                  <td className="hidden px-4 py-3 text-muted md:table-cell">{tx.toAccount ? t('route', { from: tx.account.name, to: tx.toAccount.name }) : tx.account.name}</td><td className="hidden px-4 py-3 whitespace-nowrap text-muted md:table-cell">{date(tx.date)}</td>
                  <td className="px-2 py-3 text-end md:px-4"><span className={cn('money font-medium', (tx.type === 'INCOME' || tx.type === 'REFUND') && 'text-success')}>{signed(tx)}</span></td>
                  <td className="pe-2"><Menu trigger={<Button variant="ghost" size="icon" aria-label={common('actionsFor', { name: tx.description || types(tx.type) })}><Ellipsis /></Button>}>
                    <MenuItem onSelect={() => setActive({ kind: 'edit', row: tx })}><Pencil />{common('edit')}</MenuItem>{canRefund && <MenuItem onSelect={() => setActive({ kind: 'refund', row: tx })}><Undo2 />{t('refund')}</MenuItem>}<MenuItem danger onSelect={() => setActive({ kind: 'delete', row: tx })}><Trash2 />{common('delete')}</MenuItem></Menu></td>
                </tr>);
            })}</tbody></table>
          {data.total > PAGE_SIZE && <div className="flex items-center justify-between border-t px-4 py-2.5 text-sm text-muted"><span>{t('page', { page: number(page), pages: number(Math.ceil(data.total / PAGE_SIZE)) })}</span><div className="flex gap-1"><Button variant="secondary" size="icon" aria-label={t('previous')} disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft className="rtl:rotate-180" /></Button><Button variant="secondary" size="icon" aria-label={t('next')} disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage(page + 1)}><ChevronRight className="rtl:rotate-180" /></Button></div></div>}
        </div>
      )}</Loaded>
      {active?.kind === 'edit' && <EditTransactionDialog transaction={active.row} onClose={close} />}{active?.kind === 'refund' && <RefundDialog transaction={active.row} onClose={close} />}
      <ConfirmDialog open={active?.kind === 'delete'} onOpenChange={close} title={t('deleteTitle')} body={t('deleteBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (active) remove.mutate(active.row.id); }} />
    </>
  );
}
