'use client';
import type { UserDto } from '@finora/contracts';
import { Bell, CheckCheck, Languages, LogOut, Search, Settings, SunMoon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Loaded } from '@/components/ui/display';
import { Menu, MenuItem, Popover } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction, useAppLocale, useFormat } from '@/lib/hooks';
import { rememberLocale, rememberTheme } from '@/lib/preferences';
import { useMe, useNotifications } from '@/lib/queries';
import { leaveApp } from '@/lib/session';

type Theme = UserDto['preferences']['theme'];
/** Applies at once, then saves to both the cookie (next page load) and the account (other devices). */
export function useAppearance() {
  const router = useRouter();
  const save = useAction((preferences: { theme?: Theme; locale?: 'en' | 'ar' }) => api.patch('/users/me/preferences', preferences));
  return {
    setTheme: (theme: Theme) => { document.documentElement.dataset.theme = theme; void rememberTheme(theme); save.mutate({ theme }); },
    setLocale: (locale: 'en' | 'ar') => { save.mutate({ locale }); void rememberLocale(locale).then(() => router.refresh()); },
  };
}

function Notifications() {
  const t = useTranslations('notifications');
  const query = useNotifications();
  const { message, date, number } = useFormat();
  const read = useAction((id: string | null) => api.post(id ? `/notifications/${id}/read` : '/notifications/read-all'));
  const unread = query.data?.unread ?? 0;
  return (
    <Popover className="w-88 max-w-[calc(100vw-1.5rem)]" trigger={<Button variant="ghost" size="icon" className="relative" aria-label={unread ? t('unread', { count: unread, shown: number(unread) }) : t('title')}><Bell />{unread > 0 && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-primary" />}</Button>}>
      <div className="flex items-center justify-between border-b px-4 py-3"><p className="font-medium">{t('title')}</p>{unread > 0 && <Button variant="ghost" size="sm" onClick={() => read.mutate(null)}><CheckCheck />{t('readAll')}</Button>}</div>
      <div className="max-h-96 overflow-y-auto p-1.5">
        <Loaded query={query}>{(page) => page.items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">{t('empty')}</p> : (
          <ul>{page.items.map((n) => (
            <li key={n.id}><button type="button" disabled={Boolean(n.readAt)} onClick={() => read.mutate(n.id)} className="flex w-full gap-3 rounded-lg px-3 py-2.5 text-start text-sm enabled:hover:bg-raised">
              <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-raised' : 'bg-primary')} aria-hidden /><span className={cn(n.readAt && 'text-muted')}>{message(n)}<span className="mt-0.5 block text-xs text-muted">{date(n.createdAt)}{!n.readAt && <span className="sr-only"> · {t('markRead')}</span>}</span></span>
            </button></li>))}</ul>
        )}</Loaded>
      </div>
    </Popover>
  );
}

export function Topbar({ menu, onSearch }: { menu: ReactNode; onSearch: () => void }) {
  const t = useTranslations('nav');
  const common = useTranslations('common');
  const { data: me } = useMe();
  const locale = useAppLocale();
  const { setTheme, setLocale } = useAppearance();
  const toggleTheme = () => setTheme(getComputedStyle(document.documentElement).colorScheme.includes('light') ? 'dark' : 'light');
  return (
    <header className="sticky top-0 z-20 flex h-15 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md sm:px-6 lg:px-8">
      {menu}
      <button type="button" onClick={onSearch} className="press flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-panel px-3 text-sm text-muted hover:border-primary/45 sm:max-w-sm"><Search className="size-4 shrink-0" aria-hidden /><span className="truncate">{t('search')}</span><kbd className="ms-auto hidden rounded border bg-surface px-1.5 font-sans text-xs sm:block" dir="ltr">Ctrl K</kbd></button>
      <div className="ms-auto flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label={t('theme')} onClick={toggleTheme}><SunMoon /></Button>
        <Notifications />
        <Menu trigger={<button type="button" aria-label={t('account')} className="press ms-1 grid size-9 place-items-center rounded-full bg-accent text-sm font-semibold text-white">{me?.fullName.trim().charAt(0).toUpperCase()}</button>}>
          <div className="border-b px-2.5 pt-1.5 pb-2.5"><p className="text-sm font-medium">{me?.fullName}</p><p className="text-xs text-muted" dir="ltr">{me?.email}</p></div>
          <MenuItem className="mt-1.5" asChild><Link href="/settings"><Settings />{t('settings')}</Link></MenuItem>
          <MenuItem onSelect={() => setLocale(locale === 'ar' ? 'en' : 'ar')}><Languages />{common('otherLanguage')}</MenuItem>
          <MenuItem onSelect={() => void leaveApp()}><LogOut />{t('logout')}</MenuItem>
        </Menu>
      </div>
    </header>
  );
}
