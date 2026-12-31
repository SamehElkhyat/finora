'use client';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from '@finora/contracts';
import { CircleCheck, CircleX, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Form, TextField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAppLocale } from '@/lib/hooks';
import { enterApp } from '@/lib/session';

const Heading = ({ title, body }: { title: string; body: string }) => <div className="mb-6"><h1 className="text-xl font-semibold">{title}</h1><p className="mt-1 text-sm text-muted">{body}</p></div>;
const TextLink = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="font-medium text-primary-text underline-offset-4 hover:underline">{children}</Link>;

export function LoginForm() {
  const t = useTranslations('auth');
  const expired = useSearchParams().has('expired');
  return (
    <>
      <Heading title={t('loginTitle')} body={expired ? t('expired') : t('loginBody')} />
      <Form schema={loginSchema} defaults={{ email: '', password: '' }} submit={t('login')} onSubmit={async (values) => { await api.post('/auth/login', values); await enterApp(); }} footer={<span className="me-auto text-sm"><TextLink href="/forgot-password">{t('forgot')}</TextLink></span>}>
        <TextField name="email" type="email" label={t('email')} autoComplete="email" dir="ltr" /><TextField name="password" type="password" label={t('password')} autoComplete="current-password" dir="ltr" />
      </Form>
      <p className="mt-6 text-center text-sm text-muted">{t('noAccount')} <TextLink href="/register">{t('register')}</TextLink></p>
    </>
  );
}
export function RegisterForm() {
  const t = useTranslations('auth');
  const locale = useAppLocale();
  return (
    <>
      <Heading title={t('registerTitle')} body={t('registerBody')} />
      <Form schema={registerSchema} defaults={{ fullName: '', email: '', password: '', locale }} submit={t('register')} onSubmit={async (values) => { await api.post('/auth/register', values); await enterApp(); }}>
        <TextField name="fullName" label={t('fullName')} autoComplete="name" /><TextField name="email" type="email" label={t('email')} autoComplete="email" dir="ltr" />
        <TextField name="password" type="password" label={t('password')} hint={t('passwordHint')} autoComplete="new-password" dir="ltr" />
      </Form>
      <p className="mt-6 text-center text-sm text-muted">{t('haveAccount')} <TextLink href="/login">{t('login')}</TextLink></p>
    </>
  );
}
function Outcome({ ok, title, body, href, action }: { ok: boolean; title: string; body: string; href: string; action: string }) {
  const Icon = ok ? CircleCheck : CircleX;
  return <div role="status" className="grid justify-items-center gap-3 text-center"><Icon className={ok ? 'size-9 text-success' : 'size-9 text-danger'} aria-hidden /><h1 className="text-xl font-semibold">{title}</h1><p className="text-sm text-muted">{body}</p><Button asChild className="mt-2"><Link href={href}>{action}</Link></Button></div>;
}
export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const [sent, setSent] = useState(false);
  if (sent) return <Outcome ok title={t('resetSentTitle')} body={t('resetSentBody')} href="/login" action={t('login')} />;
  return (
    <>
      <Heading title={t('forgotTitle')} body={t('forgotBody')} />
      <Form schema={forgotPasswordSchema} defaults={{ email: '' }} submit={t('sendReset')} onSubmit={async (values) => { await api.post('/auth/forgot-password', values); setSent(true); }} footer={<span className="me-auto text-sm"><TextLink href="/login">{t('login')}</TextLink></span>}>
        <TextField name="email" type="email" label={t('email')} autoComplete="email" dir="ltr" />
      </Form>
    </>
  );
}
export function ResetPasswordForm() {
  const t = useTranslations('auth');
  const token = useSearchParams().get('token') ?? '';
  const [done, setDone] = useState(false);
  if (token.length < 20) return <Outcome ok={false} title={t('linkInvalidTitle')} body={t('linkInvalidBody')} href="/forgot-password" action={t('sendReset')} />;
  if (done) return <Outcome ok title={t('resetDoneTitle')} body={t('resetDoneBody')} href="/login" action={t('login')} />;
  return (
    <>
      <Heading title={t('resetTitle')} body={t('resetBody')} />
      <Form schema={resetPasswordSchema} defaults={{ token, password: '' }} submit={t('savePassword')} onSubmit={async (values) => { await api.post('/auth/reset-password', values); setDone(true); }}>
        <TextField name="password" type="password" label={t('newPassword')} hint={t('passwordHint')} autoComplete="new-password" dir="ltr" />
      </Form>
    </>
  );
}
export function VerifyEmail() {
  const t = useTranslations('auth');
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'busy' | 'ok' | 'failed'>('busy');
  const started = useRef(false);
  useEffect(() => {
    // The token works once, so a second effect run must not use it again.
    if (started.current) return;
    started.current = true;
    api.post('/auth/verify-email', { token }).then(() => setState('ok'), () => setState('failed'));
  }, [token]);
  if (state === 'busy') return <p role="status" className="flex items-center justify-center gap-2 text-muted"><LoaderCircle className="size-5 animate-spin" aria-hidden />{t('verifying')}</p>;
  return <Outcome ok={state === 'ok'} title={state === 'ok' ? t('verifiedTitle') : t('linkInvalidTitle')} body={state === 'ok' ? t('verifiedBody') : t('verifyFailedBody')} href="/dashboard" action={t('continue')} />;
}
