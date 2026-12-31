'use client';
import { accountSchema, categorySchema, changePasswordSchema, CURRENCIES, deleteAccountSchema, NOTIFICATION_TYPES, updateProfileSchema, updateUserSchema, type AccountDto, type CategoryDto, type UserDto } from '@finora/contracts';
import { Download, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { z } from 'zod';
import { Form, MoneyField, SelectField, SliderField, SwitchField, TextField, Toggle } from '@/components/form/form';
import { useAppearance } from '@/components/shell/topbar';
import { Button } from '@/components/ui/button';
import { Badge, Card, Loaded, PageHeader, Tabs } from '@/components/ui/display';
import { ConfirmDialog, Dialog, Menu, MenuItem } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useAppLocale, useFormat } from '@/lib/hooks';
import { useAccounts, useAdvisorStatus, useCategories, useMe, useProfile, useSessions } from '@/lib/queries';
import { leaveApp } from '@/lib/session';

const TABS = ['general', 'accounts', 'planning', 'notifications', 'security', 'data'] as const;
type Tab = (typeof TABS)[number];

export function SettingsPage() {
  const t = useTranslations('settings');
  const router = useRouter();
  const requested = useSearchParams().get('tab') as Tab | null;
  const tab = requested && TABS.includes(requested) ? requested : 'general';
  const me = useMe();
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <div className="mb-5 flex"><Tabs value={tab} onChange={(value) => router.replace(`/settings?tab=${value}`, { scroll: false })} label={t('title')} options={TABS.map((value) => ({ value, label: t(`tabs.${value}`) }))} /></div>
      <Loaded query={me}>{(user) => <div className="grid max-w-3xl gap-5">
        {tab === 'general' && <General user={user} />}{tab === 'accounts' && <><Accounts /><Categories /></>}{tab === 'planning' && <Planning user={user} />}{tab === 'notifications' && <Notifications user={user} />}{tab === 'security' && <Security user={user} />}{tab === 'data' && <Data />}
      </div>}</Loaded>
    </>
  );
}
function General({ user }: { user: UserDto }) {
  const t = useTranslations('settings');
  const locale = useAppLocale();
  const { setTheme, setLocale } = useAppearance();
  const save = useAction((body: unknown) => api.patch('/users/me', body), { success: t('saved'), silent: true });
  const zones = Intl.supportedValuesOf('timeZone');
  return (
    <>
      <Card title={t('profile')}><Form schema={updateUserSchema.required()} defaults={{ fullName: user.fullName, timezone: user.timezone }} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)}><TextField name="fullName" label={t('fullName')} autoComplete="name" /><SelectField name="timezone" label={t('timezone')} hint={t('timezoneHint')} options={[...new Set([user.timezone, ...zones])].map((z) => ({ value: z, label: z.replaceAll('_', ' ') }))} /></Form></Card>
      <Card title={t('appearance')}><div className="grid gap-5 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-medium">{t('language')}<select className="field font-normal" value={locale} onChange={(e) => setLocale(e.target.value as 'en' | 'ar')}><option value="en">English</option><option value="ar">العربية</option></select></label><label className="grid gap-1.5 text-sm font-medium">{t('theme')}<select className="field font-normal" value={user.preferences.theme} onChange={(e) => setTheme(e.target.value as 'dark' | 'light' | 'system')}>{(['dark', 'light', 'system'] as const).map((v) => <option key={v} value={v}>{t(`themes.${v}`)}</option>)}</select></label></div></Card>
    </>
  );
}
const accountFormSchema = accountSchema.extend({ isSpendable: z.boolean() });
function Accounts() {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const query = useAccounts();
  const { money, currency } = useFormat();
  const [active, setActive] = useState<{ kind: 'form' | 'delete'; account: AccountDto | null } | null>(null);
  const close = () => setActive(null);
  const account = active?.account ?? null;
  const save = useAction((body: { name: string; isSpendable: boolean }) => (account ? api.patch(`/accounts/${account.id}`, { name: body.name, isSpendable: body.isSpendable }) : api.post('/accounts', body)), { success: t('saved'), silent: true, onSuccess: close });
  const remove = useAction((id: string) => api.delete(`/accounts/${id}`), { success: t('removed'), onSuccess: close });
  return (
    <Card title={t('accounts')} description={t('accountsBody')} action={<Button size="sm" variant="secondary" onClick={() => setActive({ kind: 'form', account: null })}><Plus />{t('addAccount')}</Button>}>
      <Loaded query={query}>{(accounts) => accounts.length ? <ul className="divide-y">{accounts.filter((a) => !a.isArchived).map((a) => <li key={a.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{a.name}</p><p className="flex flex-wrap gap-1.5 text-sm text-muted">{t(`accountTypes.${a.type}`)}{!a.isSpendable && <Badge tone="info">{t('heldSavings')}</Badge>}{a.currency !== currency && <Badge tone="warn">{t('otherCurrency')}</Badge>}</p></div><span className="money font-medium">{money(a.balance, { currency: a.currency })}</span><Menu trigger={<Button variant="ghost" size="icon" aria-label={common('actionsFor', { name: a.name })}><Ellipsis /></Button>}><MenuItem onSelect={() => setActive({ kind: 'form', account: a })}><Pencil />{common('edit')}</MenuItem><MenuItem danger onSelect={() => setActive({ kind: 'delete', account: a })}><Trash2 />{common('delete')}</MenuItem></Menu></li>)}</ul> : <p className="text-sm text-muted">{t('noAccounts')}</p>}</Loaded>
      {active?.kind === 'form' && <Dialog open onOpenChange={close} title={account ? t('editAccount') : t('addAccount')} description={account ? t('editAccountBody') : undefined}>
        <Form schema={accountFormSchema} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)} defaults={account ? { name: account.name, type: account.type, currency: account.currency as 'EGP', openingBalance: '0', isSpendable: account.isSpendable } : { name: '', type: 'BANK', currency: currency as 'EGP', openingBalance: '0', isSpendable: true }}>
          <TextField name="name" label={t('name')} />{!account && <><div className="grid gap-4 sm:grid-cols-2"><SelectField name="type" label={t('accountType')} options={(['CASH', 'BANK', 'SAVINGS', 'OTHER'] as const).map((value) => ({ value, label: t(`accountTypes.${value}`) }))} /><SelectField name="currency" label={t('currency')} options={CURRENCIES.map((value) => ({ value, label: value }))} /></div><OpeningBalance /></>}<SwitchField name="isSpendable" label={t('spendable')} hint={t('spendableHint')} />
        </Form></Dialog>}
      <ConfirmDialog open={active?.kind === 'delete'} onOpenChange={close} title={t('deleteAccountTitle')} body={t('deleteAccountBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (account) remove.mutate(account.id); }} />
    </Card>
  );
}
function OpeningBalance() {
  const t = useTranslations('settings');
  return <MoneyField name="openingBalance" label={t('openingBalance')} currency={useFormContext().watch('currency') as string} />;
}
function Categories() {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const query = useCategories();
  const format = useFormat();
  const [active, setActive] = useState<{ kind: 'form' | 'delete'; category: CategoryDto | null } | null>(null);
  const close = () => setActive(null);
  const category = active?.category ?? null;
  // The name goes along only when it changed: renaming a built-in category turns off its translation.
  const save = useAction((body: { name: string; isEssential: boolean }) => (category ? api.patch(`/categories/${category.id}`, { isEssential: body.isEssential, ...(body.name !== format.category(category) ? { name: body.name } : {}) }) : api.post('/categories', body)), { success: t('saved'), silent: true, onSuccess: close });
  const remove = useAction((id: string) => api.delete(`/categories/${id}`), { success: t('removed'), onSuccess: close });
  return (
    <Card title={t('categories')} action={<Button size="sm" variant="secondary" onClick={() => setActive({ kind: 'form', category: null })}><Plus />{t('addCategory')}</Button>}>
      <Loaded query={query}>{(all) => <ul className="grid gap-x-8 sm:grid-cols-2">{all.map((c) => <li key={c.id} className="flex items-center gap-2 border-b py-1.5 text-sm"><span className="min-w-0 flex-1 truncate">{format.category(c)}</span><span className="text-xs text-muted">{c.kind === 'INCOME' ? t('kindIncome') : c.isEssential ? t('kindEssential') : t('kindOptional')}</span><Menu trigger={<Button variant="ghost" size="icon" className="size-8" aria-label={common('actionsFor', { name: format.category(c) })}><Ellipsis /></Button>}><MenuItem onSelect={() => setActive({ kind: 'form', category: c })}><Pencil />{common('edit')}</MenuItem><MenuItem danger onSelect={() => setActive({ kind: 'delete', category: c })}><Trash2 />{common('delete')}</MenuItem></Menu></li>)}</ul>}</Loaded>
      {active?.kind === 'form' && <Dialog open onOpenChange={close} title={category ? t('editCategory') : t('addCategory')}><Form schema={categorySchema} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)} defaults={category ? { name: format.category(category), kind: category.kind, isEssential: category.isEssential } : { name: '', kind: 'EXPENSE', isEssential: false }}><TextField name="name" label={t('name')} />{!category && <SelectField name="kind" label={t('kind')} options={[{ value: 'EXPENSE', label: t('kindExpense') }, { value: 'INCOME', label: t('kindIncome') }]} />}<SwitchField name="isEssential" label={t('kindEssential')} hint={t('essentialHint')} /></Form></Dialog>}
      <ConfirmDialog open={active?.kind === 'delete'} onOpenChange={close} title={t('deleteCategoryTitle')} body={t('deleteCategoryBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (category) remove.mutate(category.id); }} />
    </Card>
  );
}
const FACTORS = ['necessity', 'urgency', 'personalImportance', 'postponementImpact', 'deadline'] as const;
const weightsFormSchema = z.object(Object.fromEntries(FACTORS.map((f) => [f, z.number()])) as Record<(typeof FACTORS)[number], z.ZodNumber>)
  .refine((w) => FACTORS.some((f) => w[f] > 0), { path: ['deadline'], message: 'weights' })
  .transform((w) => ({ priorityWeights: Object.fromEntries(FACTORS.map((f) => [f, w[f] / 100])) }));
function Reserve() {
  const t = useTranslations('settings');
  const o = useTranslations('onboarding');
  const isFixed = useFormContext().watch('reserveMode') === 'FIXED';
  return <div className="grid gap-4 sm:grid-cols-2"><SelectField name="reserveMode" label={o('reserveMode')} options={(['FIXED', 'MONTHS_OF_ESSENTIALS'] as const).map((value) => ({ value, label: o(`reserveModes.${value}`) }))} />{isFixed ? <MoneyField name="reserveValue" label={o('reserveAmount')} /> : <TextField name="reserveValue" inputMode="decimal" label={o('reserveMonths')} hint={t('reserveMonthsHint')} />}</div>;
}
function Planning({ user }: { user: UserDto }) {
  const t = useTranslations('settings');
  const o = useTranslations('onboarding');
  const wishlist = useTranslations('wishlist');
  const query = useProfile();
  const saveProfile = useAction((body: unknown) => api.patch('/financial-profile', body), { success: t('saved'), silent: true });
  const savePreferences = useAction((body: unknown) => api.patch('/users/me/preferences', body), { success: t('saved'), silent: true });
  const status = useAdvisorStatus();
  const w = user.preferences.priorityWeights;
  return (
    <Loaded query={query}>{(p) => <>
      <Card title={t('currencyTitle')} description={t('currencyBody')}><Form schema={updateProfileSchema} defaults={{ currency: p.currency as 'EGP' }} submit={t('save')} onSubmit={(body) => saveProfile.mutateAsync(body)}><SelectField name="currency" label={t('currency')} options={CURRENCIES.map((value) => ({ value, label: value }))} /></Form></Card>
      <Card title={t('planningTitle')} description={t('planningBody')}><Form schema={updateProfileSchema} defaults={{ incomeStability: p.incomeStability, reserveMode: p.reserveMode, reserveValue: p.reserveValue, allocationPercent: p.allocationPercent }} submit={t('save')} onSubmit={(body) => saveProfile.mutateAsync(body)}><SelectField name="incomeStability" label={o('stability')} options={(['STABLE', 'VARIABLE', 'IRREGULAR'] as const).map((value) => ({ value, label: o(`stabilities.${value}`) }))} /><Reserve /><SliderField name="allocationPercent" label={o('allocation')} hint={o('allocationHint')} /></Form></Card>
      <Card title={t('weights')} description={t('weightsBody')}><Form schema={weightsFormSchema} defaults={Object.fromEntries(FACTORS.map((f) => [f, Math.round(w[f] * 100)]))} submit={t('save')} onSubmit={(body) => savePreferences.mutateAsync(body)}>{FACTORS.map((f) => <SliderField key={f} name={f} label={f === 'deadline' ? wishlist('neededBy') : wishlist(f)} />)}</Form></Card>
      <Card title={t('ai')}><Toggle checked={user.preferences.aiEnabled} onChange={(aiEnabled) => savePreferences.mutate({ aiEnabled })} label={t('aiToggle')} hint={status.data && !status.data.aiConfigured ? t('aiNotConfigured') : t('aiHint')} /></Card>
    </>}</Loaded>
  );
}
function Notifications({ user }: { user: UserDto }) {
  const t = useTranslations('settings');
  const save = useAction((body: unknown) => api.patch('/users/me/preferences', body));
  const { mutedNotifications: muted, notificationFrequency } = user.preferences;
  const isOff = notificationFrequency === 'OFF';
  return (
    <Card title={t('tabs.notifications')} description={t('notificationsBody')}>
      <label className="grid max-w-xs gap-1.5 text-sm font-medium">{t('frequency')}<select className="field font-normal" value={notificationFrequency} onChange={(e) => save.mutate({ notificationFrequency: e.target.value })}>{(['DAILY', 'WEEKLY', 'OFF'] as const).map((v) => <option key={v} value={v}>{t(`frequencies.${v}`)}</option>)}</select></label>
      <div className="mt-5 grid gap-4 border-t pt-5">{NOTIFICATION_TYPES.map((type) => <Toggle key={type} label={t(`types.${type}`)} checked={!isOff && !muted.includes(type)} disabled={isOff || save.isPending} onChange={(on) => save.mutate({ mutedNotifications: on ? muted.filter((m) => m !== type) : [...muted, type] })} />)}</div>
    </Card>
  );
}
function Security({ user }: { user: UserDto }) {
  const t = useTranslations('settings');
  const auth = useTranslations('auth');
  const query = useSessions();
  const { date } = useFormat();
  const [round, setRound] = useState(0);
  const change = useAction((body: unknown) => api.post('/auth/change-password', body), { success: t('passwordChanged'), silent: true, onSuccess: () => setRound(round + 1) });
  const resend = useAction(() => api.post('/auth/resend-verification'), { success: t('verificationSent') });
  const revoke = useAction((id: string) => api.delete(`/auth/sessions/${id}`), { success: t('sessionEnded') });
  return (
    <>
      <Card title={auth('email')}><div className="flex flex-wrap items-center justify-between gap-3"><p dir="ltr">{user.email}</p>{user.emailVerified ? <Badge tone="good">{t('verified')}</Badge> : <Button size="sm" variant="secondary" loading={resend.isPending} onClick={() => resend.mutate()}>{t('verify')}</Button>}</div></Card>
      <Card title={t('password')} description={t('passwordBody')}><Form key={round} schema={changePasswordSchema} defaults={{ currentPassword: '', newPassword: '' }} submit={t('changePassword')} onSubmit={(body) => change.mutateAsync(body)}><TextField name="currentPassword" type="password" autoComplete="current-password" label={t('currentPassword')} dir="ltr" /><TextField name="newPassword" type="password" autoComplete="new-password" label={auth('newPassword')} hint={auth('passwordHint')} dir="ltr" /></Form></Card>
      <Card title={t('sessions')} description={t('sessionsBody')}><Loaded query={query}>{(sessions) => <ul className="divide-y">{sessions.map((s) => <li key={s.id} className="flex items-center justify-between gap-4 py-3 text-sm"><div className="min-w-0"><p className="truncate" dir="ltr">{s.userAgent ?? t('unknownDevice')}</p><p className="text-muted">{t('lastUsed', { date: date(s.lastUsedAt) })}</p></div>{s.isCurrent ? <Badge tone="good">{t('thisDevice')}</Badge> : <Button size="sm" variant="secondary" onClick={() => revoke.mutate(s.id)}>{t('endSession')}</Button>}</li>)}</ul>}</Loaded></Card>
    </>
  );
}
function Data() {
  const t = useTranslations('settings');
  const [open, setOpen] = useState(false);
  const exportData = useAction(async () => {
    const blob = new Blob([JSON.stringify(await api.get('/users/me/export'), null, 2)], { type: 'application/json' });
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'finora-export.json' });
    link.click();
    URL.revokeObjectURL(link.href);
  }, { success: t('exported') });
  return (
    <>
      <Card title={t('export')} description={t('exportBody')}><Button variant="secondary" loading={exportData.isPending} onClick={() => exportData.mutate()}><Download />{t('exportButton')}</Button></Card>
      <Card title={t('deleteAccount')} description={t('deleteAccountWarning')} className="border-danger/40"><Button variant="danger" onClick={() => setOpen(true)}><Trash2 />{t('deleteAccount')}</Button></Card>
      <Dialog open={open} onOpenChange={setOpen} title={t('deleteAccount')} description={t('deleteAccountConfirm')}><Form schema={deleteAccountSchema} defaults={{ password: '' }} submit={t('deleteForever')} onSubmit={async (body) => { await api.delete('/users/me', body); await leaveApp(); }}><TextField name="password" type="password" autoComplete="current-password" label={t('currentPassword')} dir="ltr" /></Form></Dialog>
    </>
  );
}
