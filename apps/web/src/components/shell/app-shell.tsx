'use client';
import { Menu as MenuIcon, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Dialog as RadixDialog } from 'radix-ui';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { TransactionDialog } from '@/features/records/transaction-form';
import { WishlistDialog } from '@/features/planning/wishlist-form';
import { ApiRequestError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useMe } from '@/lib/queries';
import { NAV } from './nav';
import { Topbar } from './topbar';

const CommandPalette = dynamic(() => import('./command-palette'), { ssr: false });

type Quick = 'transaction' | 'wishlist' | null;
const QuickAddContext = createContext<(form: Quick) => void>(() => undefined);
/** Opens an add form from anywhere: the palette, the dashboard or an empty state. */
export const useQuickAdd = () => useContext(QuickAddContext);

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('main')} className="grid gap-5 px-3">
      {NAV.map((group) => (
        <div key={group.key ?? 'home'}>
          {group.key && <p className="mb-1.5 px-3 text-xs text-muted">{t(group.key)}</p>}
          <ul className="grid gap-0.5">
            {group.items.map(({ href, key, icon: Icon }) => {
              const active = pathname === href;
              return <li key={href}><Link href={href} {...(onNavigate ? { onClick: onNavigate } : {})} aria-current={active ? 'page' : undefined} className={cn('flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors', active ? 'bg-primary/16 font-medium text-foreground' : 'text-muted hover:bg-raised/60 hover:text-foreground')}><Icon className={cn('size-4.5', active && 'text-primary-text')} aria-hidden />{t(key)}</Link></li>;
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const common = useTranslations('common');
  const router = useRouter();
  const pathname = usePathname();
  const { data: me, error } = useMe();
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [quick, setQuick] = useState<Quick>(null);
  const openQuick = useMemo(() => (form: Quick) => setQuick(form), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette((open) => !open); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (error instanceof ApiRequestError && error.status === 401) window.location.assign('/login?expired=1'); }, [error]);
  useEffect(() => { if (me && !me.onboarded) router.replace('/onboarding'); }, [me, router]);

  return (
    <QuickAddContext.Provider value={openQuick}>
      <a href="#content" className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-ink focus:not-sr-only focus:fixed focus:start-4 focus:top-3">{t('skip')}</a>
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-60 flex-col overflow-y-auto border-e bg-panel lg:flex">
        <Link href="/dashboard" aria-label="Finora" className="px-6 pt-5 pb-6"><Logo /></Link><Navigation />
      </aside>
      <RadixDialog.Root open={drawer} onOpenChange={setDrawer}>
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="anim-overlay fixed inset-0 z-40 bg-black/60 lg:hidden" />
          <RadixDialog.Content aria-describedby={undefined} className="anim-drawer fixed inset-y-0 start-0 z-50 w-72 max-w-[85vw] overflow-y-auto border-e bg-panel pb-6 lg:hidden">
            <div className="flex items-center justify-between px-5 py-4"><RadixDialog.Title asChild><span><Logo /><span className="sr-only">{t('main')}</span></span></RadixDialog.Title><RadixDialog.Close asChild><Button variant="ghost" size="icon" aria-label={common('close')}><X /></Button></RadixDialog.Close></div>
            <Navigation onNavigate={() => setDrawer(false)} />
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>
      <div className="lg:ps-60">
        <Topbar onSearch={() => setPalette(true)} menu={<Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('open')} onClick={() => setDrawer(true)}><MenuIcon /></Button>} />
        <main id="content" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 pt-6 pb-16 outline-none sm:px-6 lg:px-8"><div key={pathname} className="anim-page">{children}</div></main>
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} onQuickAdd={openQuick} />}
      <TransactionDialog open={quick === 'transaction'} onOpenChange={(open) => setQuick(open ? 'transaction' : null)} />
      <WishlistDialog open={quick === 'wishlist'} onOpenChange={(open) => setQuick(open ? 'wishlist' : null)} />
    </QuickAddContext.Provider>
  );
}
