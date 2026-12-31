'use client';
import { CircleAlert, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Tabs as RadixTabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useErrorText } from '@/lib/hooks';
import { Button } from './button';

export function Card({ title, action, children, className, description }: { title?: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('card min-w-0 p-5', className)}>
      {title && <header className="mb-4 flex items-start justify-between gap-3"><div><h2 className="font-semibold">{title}</h2>{description && <p className="mt-0.5 text-sm text-muted">{description}</p>}</div>{action}</header>}
      {children}
    </section>
  );
}
export function PageHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl"><h1 className="text-2xl font-semibold tracking-tight rtl:tracking-normal">{title}</h1><p className="mt-1 text-muted">{description}</p></div>
      {children && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
const TONES = { neutral: 'bg-raised text-foreground', good: 'bg-success/14 text-success', warn: 'bg-warning/14 text-warning', bad: 'bg-danger/14 text-danger', info: 'bg-primary/16 text-primary-text', accent: 'bg-accent/18 text-foreground' };
export type Tone = keyof typeof TONES;
export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone])}>{children}</span>;
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('animate-pulse rounded-lg bg-raised/60', className)} />;

export function EmptyState({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <span className="grid size-11 place-items-center rounded-xl border bg-surface text-muted"><Icon className="size-5" aria-hidden /></span>
      <p className="mt-4 font-medium">{title}</p><p className="mt-1 max-w-sm text-sm text-muted">{body}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}
interface QueryLike<T> { data: T | undefined; error: unknown; refetch: () => unknown }
/** Loading, error and ready states for a query, so no page can forget one. */
export function Loaded<T>({ query, skeleton, children }: { query: QueryLike<T>; skeleton?: ReactNode; children: (data: T) => ReactNode }) {
  const t = useTranslations('common');
  const describe = useErrorText();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) {
    return (
      <div role="alert" className="card flex flex-col items-center gap-3 p-8 text-center"><CircleAlert className="size-6 text-danger" aria-hidden /><p>{describe(query.error)}</p><Button variant="secondary" size="sm" onClick={() => void query.refetch()}>{t('retry')}</Button></div>
    );
  }
  return <div role="status" aria-label={t('loading')}>{skeleton ?? <div className="grid gap-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>}</div>;
}
/** Horizontal progress. The number beside it always carries the value; the colour only supports it. */
export function Meter({ value, label, tone = 'info', className }: { value: number; label: string; tone?: 'info' | 'good' | 'warn' | 'bad'; className?: string }) {
  const width = Math.min(100, Math.max(0, value));
  const fill = { info: 'bg-primary', good: 'bg-success', warn: 'bg-warning', bad: 'bg-danger' }[tone];
  return <div role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className={cn('h-2 overflow-hidden rounded-full bg-raised', className)}><div className={cn('h-full rounded-full', fill)} style={{ width: `${width}%` }} /></div>;
}
export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <RadixTabs.Root className="max-w-full min-w-0" value={value} onValueChange={(next) => onChange(next as T)}>
      <RadixTabs.List aria-label={label} className="flex max-w-full gap-1 overflow-x-auto rounded-xl border bg-panel p-1">
        {options.map((o) => <RadixTabs.Trigger key={o.value} value={o.value} className="press rounded-lg px-3 py-1.5 text-sm whitespace-nowrap text-muted hover:text-foreground data-[state=active]:bg-raised data-[state=active]:text-foreground">{o.label}</RadixTabs.Trigger>)}
      </RadixTabs.List>
    </RadixTabs.Root>
  );
}
export const Stat = ({ label, value, hint, tone }: { label: string; value: string; hint?: string | undefined; tone?: 'bad' | 'good' | undefined }) => (
  <div className="min-w-0"><p className="text-sm text-muted">{label}</p><p className={cn('money mt-1 truncate text-xl font-semibold', tone === 'bad' && 'text-danger', tone === 'good' && 'text-success')}>{value}</p>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>
);
