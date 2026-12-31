'use client';
import { ChartNoAxesColumn, Table2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/display';

export interface Series { key: string; label: string; color: string }
/** Every chart has a legend when it needs one and the same figures as a table. */
export function ChartFrame({ title, description, series, columns, rows, children, className, empty }: {
  title: string; description?: string; series: Series[]; columns: string[]; rows: string[][]; children: ReactNode; className?: string;
  /** Shown instead of the plot when there is nothing to draw. */
  empty?: string | undefined;
}) {
  const t = useTranslations('common');
  const [asTable, setAsTable] = useState(false);
  return (
    <Card title={title} {...(description ? { description } : {})} {...(className ? { className } : {})} action={!empty && <Button variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? <ChartNoAxesColumn /> : <Table2 />}{asTable ? t('showChart') : t('showTable')}</Button>}>
      {empty ? <p className="text-sm text-muted">{empty}</p> : asTable ? (
        <div className="max-h-80 overflow-auto"><table className="w-full text-sm"><caption className="sr-only">{title}</caption><thead><tr className="border-b text-muted">{columns.map((c, i) => <th key={c} scope="col" className={`py-2 font-medium ${i ? 'ps-4 text-end' : 'text-start'}`}>{c}</th>)}</tr></thead>
          <tbody className="divide-y">{rows.map((row) => <tr key={row[0]}>{row.map((cell, i) => (i ? <td key={columns[i]} className="py-2 ps-4 text-end"><span className="money">{cell}</span></td> : <th key={columns[i]} scope="row" className="py-2 text-start font-normal whitespace-nowrap">{cell}</th>))}</tr>)}</tbody></table></div>
      ) : (
        <>
          {series.length > 1 && <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{series.map((s) => <li key={s.key} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</li>)}</ul>}
          {children}
        </>
      )}
    </Card>
  );
}
