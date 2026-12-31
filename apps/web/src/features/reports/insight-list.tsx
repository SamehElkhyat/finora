'use client';
import type { InsightDto } from '@finora/contracts';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction, useFormat } from '@/lib/hooks';

const LOOK = { INFO: [Info, 'text-primary-text'], POSITIVE: [CircleCheck, 'text-success'], WARNING: [TriangleAlert, 'text-warning'], CRITICAL: [CircleAlert, 'text-danger'] } as const;
export function InsightList({ insights }: { insights: InsightDto[] }) {
  const t = useTranslations('reports');
  const { message } = useFormat();
  const dismiss = useAction((id: string) => api.post(`/insights/${id}/dismiss`));
  return <ul className="grid gap-1">{insights.map((i) => { const [Icon, color] = LOOK[i.severity]; return <li key={i.id} className="flex items-start gap-3 py-1.5 text-sm"><Icon className={cn('mt-0.5 size-4 shrink-0', color)} aria-label={t(`severity.${i.severity}`)} /><p className="flex-1">{message(i)}</p><Button variant="ghost" size="icon" className="-my-1 size-7" aria-label={t('dismiss')} onClick={() => dismiss.mutate(i.id)}><X /></Button></li>; })}</ul>;
}
