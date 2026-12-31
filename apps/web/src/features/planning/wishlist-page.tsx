'use client';
import { WISHLIST_VIEWS, type WishlistItemDto } from '@finora/contracts';
import { Ellipsis, ExternalLink, Heart, Pencil, Play, Plus, Pause, Search, ShoppingCart, Trash2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useDeferredValue, useState } from 'react';
import { useQuickAdd } from '@/components/shell/app-shell';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, Loaded, PageHeader, Skeleton, Tabs } from '@/components/ui/display';
import { ConfirmDialog, Dialog, Menu, MenuItem } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useFormat } from '@/lib/hooks';
import { useWishlist } from '@/lib/queries';
import { EvaluationView } from './evaluation';
import { PurchaseDialog } from './purchase-dialog';
import { ACTION_TONE, CLASS_TONE } from './tones';
import { WishlistDialog } from './wishlist-form';

type View = (typeof WISHLIST_VIEWS)[number];
type Active = { kind: 'edit' | 'delete' | 'details' | 'buy'; item: WishlistItemDto } | null;

export function WishlistPage() {
  const t = useTranslations('wishlist');
  const common = useTranslations('common');
  const quickAdd = useQuickAdd();
  const [view, setView] = useState<View>('all');
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const query = useWishlist(`${view}${term ? `&search=${encodeURIComponent(term)}` : ''}`);
  const [active, setActive] = useState<Active>(null);
  const close = () => setActive(null);
  const remove = useAction((id: string) => api.delete(`/wishlist/${id}`), { success: t('deleted'), onSuccess: close });
  const setStatus = useAction(({ id, status }: { id: string; status: 'ACTIVE' | 'DEFERRED' }) => api.patch(`/wishlist/${id}`, { status }), { success: t('saved') });
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><Button asChild variant="secondary"><Link href="/shopping">{t('openPlanner')}</Link></Button><Button onClick={() => quickAdd('wishlist')}><Plus />{t('add')}</Button></PageHeader>
      <div className="mb-5 flex flex-wrap items-center gap-3"><Tabs value={view} onChange={setView} label={t('views')} options={WISHLIST_VIEWS.map((value) => ({ value, label: t(`view.${value}`) }))} />
        <div className="relative min-w-52 flex-1 lg:max-w-xs"><Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted" aria-hidden /><input type="search" className="field ps-9" aria-label={t('search')} placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
      <Loaded query={query} skeleton={<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-52" />)}</div>}>{(items) => items.length === 0 ? (
        <div className="card"><EmptyState icon={Heart} title={view === 'all' && !term ? t('emptyTitle') : t('noneInView')} body={view === 'all' && !term ? t('emptyBody') : t('noneInViewBody')}>{view === 'all' && !term && <Button onClick={() => quickAdd('wishlist')}><Plus />{t('add')}</Button>}</EmptyState></div>
      ) : <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map((item) => <ItemCard key={item.id} item={item} onAction={setActive} onStatus={(status) => setStatus.mutate({ id: item.id, status })} />)}</ul>}</Loaded>
      {active?.kind === 'edit' && <WishlistDialog open onOpenChange={close} item={active.item} />}
      {active?.kind === 'buy' && <PurchaseDialog item={{ ...active.item, categoryId: active.item.category?.id ?? null }} onClose={close} />}
      {active?.kind === 'details' && active.item.evaluation && <Dialog open onOpenChange={close} wide title={active.item.name} description={active.item.description ?? undefined}><EvaluationView evaluation={active.item.evaluation} />{active.item.notes && <p className="mt-5 border-t pt-4 text-sm whitespace-pre-wrap text-muted">{active.item.notes}</p>}</Dialog>}
      <ConfirmDialog open={active?.kind === 'delete'} onOpenChange={close} title={t('deleteTitle')} body={t('deleteBody', { name: active?.item.name ?? '' })} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (active) remove.mutate(active.item.id); }} />
    </>
  );
}
function ItemCard({ item, onAction, onStatus }: { item: WishlistItemDto; onAction: (active: Active) => void; onStatus: (status: 'ACTIVE' | 'DEFERRED') => void }) {
  const t = useTranslations('wishlist');
  const common = useTranslations('common');
  const classes = useTranslations('enums.classification');
  const actions = useTranslations('enums.action');
  const { money, date, month, category, message, number } = useFormat();
  const { evaluation } = item;
  const isBought = item.status === 'PURCHASED';
  const reason = evaluation?.reasons[0];
  // Affordable alone, but the plan gives this month's money to higher priorities. Saying "buy now" would contradict it.
  const isWaiting = Boolean(item.plannedMonth && evaluation?.suggestedMonth && item.plannedMonth > evaluation.suggestedMonth);
  return (
    <li className="card flex flex-col p-5">
      <div className="flex items-start gap-3">
        {/* User-supplied and on any host, so it is not sent through our optimizer; no-referrer keeps the visit private. */}
        {item.imageUrl && <Image unoptimized width={48} height={48} src={item.imageUrl} alt="" referrerPolicy="no-referrer" className="size-12 shrink-0 rounded-lg bg-raised object-cover" />}
        <div className="min-w-0 flex-1"><h2 className="line-clamp-2 font-semibold break-words">{item.name}</h2><p className="mt-0.5 text-sm text-muted"><span className="money text-foreground">{money(item.price)}</span>{item.category && ` · ${category(item.category)}`}</p></div>
        <Menu trigger={<Button variant="ghost" size="icon" className="-me-2 -mt-1.5" aria-label={common('actionsFor', { name: item.name })}><Ellipsis /></Button>}>
          {!isBought && <MenuItem onSelect={() => onAction({ kind: 'edit', item })}><Pencil />{common('edit')}</MenuItem>}{item.status === 'DEFERRED' && <MenuItem onSelect={() => onStatus('ACTIVE')}><Play />{t('resume')}</MenuItem>}{(item.status === 'ACTIVE' || item.status === 'PLANNED') && <MenuItem onSelect={() => onStatus('DEFERRED')}><Pause />{t('defer')}</MenuItem>}
          {item.productUrl && <MenuItem asChild><a href={item.productUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />{t('openLink')}</a></MenuItem>}<MenuItem danger onSelect={() => onAction({ kind: 'delete', item })}><Trash2 />{common('delete')}</MenuItem></Menu>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5"><Badge tone={CLASS_TONE[item.classification]}>{classes(item.classification)}</Badge>{evaluation && (isWaiting && item.plannedMonth ? <Badge tone="info">{t('plannedBadge', { month: month(item.plannedMonth) })}</Badge> : <Badge tone={ACTION_TONE[evaluation.action]}>{actions(evaluation.action)}</Badge>)}{item.status === 'DEFERRED' && <Badge>{t('view.deferred')}</Badge>}{isBought && <Badge tone="good">{t('view.purchased')}</Badge>}</div>
      {item.purchase ? <p className="mt-3 text-sm text-muted">{t('boughtFor', { amount: money(item.purchase.amount), date: date(item.purchase.date) })}</p> : reason && <p className="mt-3 text-sm text-muted">{isWaiting ? t('waiting') : message(reason)}</p>}
      {evaluation && <p className="mt-2 text-xs text-muted">{t('priorityOf', { score: number(evaluation.priority.score) })}{item.plannedMonth && !isWaiting && ` · ${t('plannedFor', { month: month(item.plannedMonth) })}`}{item.neededBy && ` · ${t('needBy', { date: date(item.neededBy) })}`}</p>}
      {!isBought && <div className="mt-auto flex gap-2 pt-4">{evaluation && <Button size="sm" variant="secondary" className="flex-1" onClick={() => onAction({ kind: 'details', item })}>{t('why')}</Button>}<Button size="sm" variant={evaluation?.action === 'BUY_NOW' && !isWaiting ? 'primary' : 'secondary'} className="flex-1" onClick={() => onAction({ kind: 'buy', item })}><ShoppingCart />{t('bought')}</Button></div>}
    </li>
  );
}
