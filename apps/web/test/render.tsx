import type { UserDto } from '@finora/contracts';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { Providers } from '@/components/providers';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';

export const me: UserDto = {
  id: 'u', email: 'mona@example.com', fullName: 'Mona Adel', timezone: 'Africa/Cairo', emailVerified: true, onboarded: true, currency: 'EGP', today: '2026-03-10',
  preferences: { locale: 'en', theme: 'dark', notificationFrequency: 'DAILY', mutedNotifications: [], aiEnabled: true, priorityWeights: { necessity: 0.3, urgency: 0.25, personalImportance: 0.15, postponementImpact: 0.15, deadline: 0.15 } },
};
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const food = { id: uuid(1), key: 'food', name: 'Food & groceries', kind: 'EXPENSE' as const, isEssential: true, isDebt: false };
export const bank = { id: uuid(2), name: 'Bank account', type: 'BANK' as const, currency: 'EGP', balance: '16500.00', isSpendable: true, isArchived: false };

export interface Call { method: string; path: string; body: unknown; headers: Record<string, string> }
interface Failure { status: number; body: unknown }
/** Answers API requests by path and records every change that was sent. */
export function mockApi(routes: Record<string, unknown> = {}, failures: Record<string, Failure> = {}): Call[] {
  const calls: Call[] = [];
  const all: Record<string, unknown> = { '/users/me': me, '/categories': [food], '/accounts': [bank], ...routes };
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const path = url.replace('/api/v1', '');
    const method = init.method ?? 'GET';
    if (method !== 'GET') calls.push({ method, path, body: typeof init.body === 'string' ? JSON.parse(init.body) as unknown : undefined, headers: init.headers as Record<string, string> });
    const failure = failures[path];
    if (failure) return Promise.resolve(new Response(JSON.stringify(failure.body), { status: failure.status }));
    const data = all[`${method} ${path}`] ?? all[path] ?? (method === 'GET' ? undefined : {});
    return Promise.resolve(data === undefined ? new Response(JSON.stringify({ code: 'NOT_FOUND', message: path }), { status: 404 }) : new Response(JSON.stringify(data), { status: 200 }));
  }));
  return calls;
}
export function renderApp(ui: ReactNode, locale: 'en' | 'ar' = 'en') {
  return render(<NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Africa/Cairo"><Providers dir={locale === 'ar' ? 'rtl' : 'ltr'} nonce={undefined}>{ui}</Providers></NextIntlClientProvider>);
}
