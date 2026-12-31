'use client';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/display';
/** The chart library is large, so it loads only on pages that draw a chart. */
export const BarPlot = dynamic(() => import('./plots').then((m) => m.BarPlot), { ssr: false, loading: () => <Skeleton className="h-65" /> });
export const LinePlot = dynamic(() => import('./plots').then((m) => m.LinePlot), { ssr: false, loading: () => <Skeleton className="h-65" /> });
export { ChartFrame, type Series } from './chart-frame';
