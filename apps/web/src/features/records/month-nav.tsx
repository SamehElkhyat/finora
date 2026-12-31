'use client';
import { addMonths } from '@finora/financial-domain';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/lib/hooks';

export function MonthNav({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const t = useTranslations('common');
  const format = useFormat();
  return (
    <div className="flex items-center gap-1 rounded-xl border bg-panel p-1"><Button variant="ghost" size="icon" className="size-8" aria-label={t('previousMonth')} onClick={() => onChange(addMonths(month, -1))}><ChevronLeft className="rtl:rotate-180" /></Button>
      <span className="min-w-32 text-center text-sm font-medium" aria-live="polite">{format.month(month)}</span><Button variant="ghost" size="icon" className="size-8" aria-label={t('nextMonth')} onClick={() => onChange(addMonths(month, 1))}><ChevronRight className="rtl:rotate-180" /></Button></div>
  );
}
