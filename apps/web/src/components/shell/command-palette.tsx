'use client';
import type { Paginated, TransactionDto, WishlistItemDto } from '@finora/contracts';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { ArrowLeftRight, Heart, Plus, ShieldCheck, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/hooks';
import { useOverview } from '@/lib/queries';
import { NAV } from './nav';

const Item = ({ icon: Icon, children, onSelect, value }: { icon: LucideIcon; children: ReactNode; onSelect: () => void; value: string }) => (
  <Command.Item value={value} onSelect={onSelect} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm data-[selected=true]:bg-raised"><Icon className="size-4 shrink-0 text-muted" aria-hidden />{children}</Command.Item>
);
/** Opened by keyboard many times a day, so it appears without animation. */
export default function CommandPalette({ onClose, onQuickAdd }: { onClose: () => void; onQuickAdd: (form: 'transaction' | 'wishlist') => void }) {
  const t = useTranslations('palette');
  const nav = useTranslations('nav');
  const router = useRouter();
  const { money, date } = useFormat();
  const overview = useOverview();
  const [text, setText] = useState('');
  const term = useDeferredValue(text.trim());
  const results = useQuery({
    queryKey: ['search', term], enabled: term.length >= 2,
    queryFn: async () => {
      const search = encodeURIComponent(term);
      const [transactions, wishlist] = await Promise.all([api.get<Paginated<TransactionDto>>(`/transactions?pageSize=5&search=${search}`), api.get<WishlistItemDto[]>(`/wishlist?view=all&search=${search}`)]);
      return { transactions: transactions.items, wishlist: wishlist.slice(0, 5) };
    },
  });
  const go = (href: string) => { onClose(); router.push(href); };
  const add = (form: 'transaction' | 'wishlist') => { onClose(); onQuickAdd(form); };
  const safe = overview.data?.position.safeToSpend.amount;
  const group = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted';
  return (
    <Command.Dialog open onOpenChange={(open) => { if (!open) onClose(); }} label={t('label')} loop overlayClassName="fixed inset-0 z-50 bg-black/60" contentClassName="fixed inset-x-3 top-[12vh] z-50 mx-auto max-w-xl overflow-hidden rounded-2xl border bg-panel shadow-card">
      <Command.Input value={text} onValueChange={setText} placeholder={t('placeholder')} className="w-full border-b bg-transparent px-4 py-3.5 outline-none placeholder:text-muted" />
      <Command.List className="max-h-[55vh] overflow-y-auto p-1.5">
        <Command.Empty className="px-4 py-8 text-center text-sm text-muted">{results.isFetching ? t('searching') : t('empty')}</Command.Empty>
        <Command.Group heading={t('actions')} className={group}>
          <Item icon={Plus} value={t('addExpense')} onSelect={() => add('transaction')}>{t('addExpense')}</Item>
          <Item icon={Heart} value={t('addWish')} onSelect={() => add('wishlist')}>{t('addWish')}</Item>
          <Item icon={ShieldCheck} value={t('safe')} onSelect={() => go('/dashboard')}>{t('safe')}{safe !== undefined && <span className="money ms-auto font-medium">{money(safe)}</span>}</Item>
        </Command.Group>
        {results.data && term.length >= 2 && (results.data.transactions.length > 0 || results.data.wishlist.length > 0) && (
          <Command.Group heading={t('results')} className={group}>
            {results.data.wishlist.map((item) => <Item key={item.id} icon={Heart} value={`${item.name} ${term} ${item.id}`} onSelect={() => go('/wishlist')}><span className="truncate">{item.name}</span><span className="money ms-auto text-muted">{money(item.price)}</span></Item>)}
            {results.data.transactions.map((tx) => <Item key={tx.id} icon={ArrowLeftRight} value={`${tx.description} ${term} ${tx.id}`} onSelect={() => go(`/transactions?search=${encodeURIComponent(term)}`)}><span className="truncate">{tx.description || tx.account.name}</span><span className="ms-auto text-muted">{date(tx.date)}</span></Item>)}
          </Command.Group>
        )}
        <Command.Group heading={t('pages')} className={group}>{NAV.flatMap((g) => [...g.items]).map(({ href, key, icon }) => <Item key={href} icon={icon} value={nav(key)} onSelect={() => go(href)}>{nav(key)}</Item>)}</Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
