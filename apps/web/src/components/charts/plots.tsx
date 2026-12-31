'use client';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFormat } from '@/lib/hooks';
import type { Series } from './chart-frame';

type Row = Record<string, string | number>;
interface PlotProps { data: Row[]; series: Series[]; height?: number }
interface TipProps { active?: boolean; label?: unknown; payload?: readonly { dataKey?: unknown; value?: unknown }[] }

function Tip({ active, label, payload, series }: TipProps & { series: Series[] }) {
  const { money } = useFormat();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-raised px-3 py-2 text-sm shadow-card"><p className="mb-1 text-muted">{String(label)}</p>
      {series.map((s) => { const point = payload.find((p) => p.dataKey === s.key); return point ? <p key={s.key} className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-sm" style={{ background: s.color }} />{s.label}<span className="money ms-auto ps-4 font-medium">{money(Number(point.value))}</span></p> : null; })}</div>
  );
}
function useAxes() {
  const { money, locale } = useFormat();
  const rtl = locale === 'ar';
  const tick = { fill: 'var(--muted)', fontSize: 12 };
  return {
    x: { dataKey: 'label', reversed: rtl, tick, tickLine: false, axisLine: { stroke: 'var(--border)' }, minTickGap: 14, tickMargin: 8 },
    y: { orientation: rtl ? 'right' as const : 'left' as const, tick, tickLine: false, axisLine: false, width: 78, tickCount: 5, tickFormatter: (value: number) => money(value, { compact: true }) },
    grid: <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />,
  };
}
const FRAME = { margin: { top: 8, right: 4, bottom: 0, left: 4 } };

export function BarPlot({ data, series, height = 260 }: PlotProps) {
  const axes = useAxes();
  return (
    <div dir="ltr" style={{ height }}><ResponsiveContainer width="100%" height="100%"><BarChart data={data} barGap={2} barCategoryGap="28%" {...FRAME}>
      {axes.grid}<XAxis {...axes.x} /><YAxis {...axes.y} /><Tooltip cursor={{ fill: 'var(--raised)', opacity: 0.45 }} content={(props) => <Tip {...(props as TipProps)} series={series} />} />
      {series.map((s) => <Bar key={s.key} dataKey={s.key} fill={s.color} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
    </BarChart></ResponsiveContainer></div>
  );
}
/** The first series gets a light fill when it stands alone; comparisons stay as plain lines. */
export function LinePlot({ data, series, height = 260 }: PlotProps) {
  const axes = useAxes();
  const hasNegative = data.some((row) => series.some((s) => Number(row[s.key]) < 0));
  return (
    <div dir="ltr" style={{ height }}><ResponsiveContainer width="100%" height="100%"><ComposedChart data={data} {...FRAME}>
      {axes.grid}<XAxis {...axes.x} /><YAxis {...axes.y} /><Tooltip cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }} content={(props) => <Tip {...(props as TipProps)} series={series} />} />{hasNegative && <ReferenceLine y={0} stroke="var(--danger)" />}
      {series.length === 1 && series[0] && <Area dataKey={series[0].key} stroke="none" fill={series[0].color} fillOpacity={0.12} isAnimationActive={false} activeDot={false} tooltipType="none" />}
      {series.map((s) => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={{ r: 4, stroke: 'var(--panel)', strokeWidth: 2 }} isAnimationActive={false} />)}
    </ComposedChart></ResponsiveContainer></div>
  );
}
