'use client';
import type { AdvisorActionType, AdvisorConversationDto, AdvisorMessageDto } from '@finora/contracts';
import { advisorMessageSchema } from '@finora/contracts';
import { LoaderCircle, MessageSquarePlus, Send, Sparkles, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge, Loaded, PageHeader } from '@/components/ui/display';
import { ConfirmDialog } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction, useFormat } from '@/lib/hooks';
import { useAdvisorStatus, useConversation, useConversations } from '@/lib/queries';

const LINKS: Partial<Record<AdvisorActionType, string>> = { OPEN_WISHLIST: '/wishlist', OPEN_PLAN: '/plan', OPEN_SIMULATOR: '/simulator', OPEN_GOALS: '/goals', OPEN_BUDGET: '/budget', OPEN_EXPENSES: '/expenses' };
const PROMPTS = ['safe', 'next', 'save', 'cut'] as const;

export function AdvisorPage() {
  const t = useTranslations('advisor');
  const common = useTranslations('common');
  const status = useAdvisorStatus();
  const conversations = useConversations();
  const [active, setActive] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdvisorConversationDto | null>(null);
  const [draft, setDraft] = useState('');
  const conversation = useConversation(active);
  const send = useAction(async (content: string) => {
    const id = active ?? (await api.post<AdvisorConversationDto>('/ai-advisor/conversations')).id;
    setActive(id);
    await api.post(`/ai-advisor/conversations/${id}/messages`, { content });
  }, { onSuccess: () => setDraft('') });
  const remove = useAction((id: string) => api.delete(`/ai-advisor/conversations/${id}`), { onSuccess: () => { if (deleting?.id === active) setActive(null); setDeleting(null); } });
  const submit = (text: string) => { const parsed = advisorMessageSchema.safeParse({ content: text }); if (parsed.success && !send.isPending) send.mutate(parsed.data.content); };
  const isAi = status.data?.aiConfigured && status.data.aiEnabled;
  const messages = active ? conversation.data?.messages ?? [] : [];
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length, send.isPending]);
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}>{status.data && <Badge tone={isAi ? 'accent' : 'neutral'}>{isAi ? t('modeAi') : t('modeRules')}</Badge>}</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="card p-3"><Button variant="secondary" size="sm" className="w-full" onClick={() => setActive(null)}><MessageSquarePlus />{t('new')}</Button>
          <Loaded query={conversations}>{(list) => list.length ? <ul className="mt-2 grid max-h-40 gap-0.5 overflow-y-auto lg:max-h-[55vh]">{list.map((c) => <li key={c.id} className={cn('flex items-center rounded-lg', c.id === active ? 'bg-raised' : 'hover:bg-raised/50')}><button type="button" aria-current={c.id === active} className="min-w-0 flex-1 truncate px-3 py-2 text-start text-sm" onClick={() => setActive(c.id)}>{c.title || t('untitled')}</button><button type="button" className="press p-2 text-muted hover:text-danger" aria-label={common('deleteNamed', { name: c.title || t('untitled') })} onClick={() => setDeleting(c)}><Trash2 className="size-3.5" /></button></li>)}</ul> : <p className="px-2 py-3 text-xs text-muted">{t('noConversations')}</p>}</Loaded></aside>
        <section className="card flex min-h-[60vh] flex-col">
          <div role="log" aria-live="polite" className="flex-1 space-y-5 p-5">
            {!active && !send.isPending && <div className="grid justify-items-center gap-4 py-10 text-center"><Sparkles className="size-7 text-accent" aria-hidden /><div><p className="font-medium">{t('startTitle')}</p><p className="mt-1 max-w-md text-sm text-muted">{isAi ? t('startAi') : t('startRules')}</p></div><ul className="flex max-w-xl flex-wrap justify-center gap-2">{PROMPTS.map((p) => <li key={p}><Button variant="secondary" size="sm" className="h-auto py-1.5 whitespace-normal" onClick={() => submit(t(`prompts.${p}`))}>{t(`prompts.${p}`)}</Button></li>)}</ul></div>}
            {messages.map((m) => (m.role === 'USER' ? <p key={m.id} className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary/18 px-4 py-2.5 whitespace-pre-wrap">{m.content}</p> : <Answer key={m.id} message={m} />))}
            {send.isPending && <><p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary/18 px-4 py-2.5 whitespace-pre-wrap">{send.variables}</p><p className="flex items-center gap-2 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden />{t('thinking')}</p></>}
            <div ref={end} />
          </div>
          <form className="border-t p-4" onSubmit={(e) => { e.preventDefault(); submit(draft); }}><div className="flex items-end gap-2"><textarea rows={1} aria-label={t('placeholder')} placeholder={t('placeholder')} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(draft); } }} className="field max-h-40 field-sizing-content resize-none" /><Button type="submit" size="icon" className="size-10" aria-label={t('send')} disabled={!draft.trim() || send.isPending}><Send className="rtl:-scale-x-100" /></Button></div><p className="mt-2 text-xs text-muted">{t('disclaimer')}</p></form>
        </section>
      </div>
      <ConfirmDialog open={deleting !== null} onOpenChange={() => setDeleting(null)} title={t('deleteTitle')} body={t('deleteBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (deleting) remove.mutate(deleting.id); }} />
    </>
  );
}
function Answer({ message }: { message: AdvisorMessageDto }) {
  const t = useTranslations('advisor');
  const { money, percent } = useFormat();
  const { response, draft } = message;
  const decide = useAction((action: 'confirm' | 'dismiss') => api.post(`/ai-advisor/drafts/${draft?.id}/${action}`));
  if (!response) return <p className="whitespace-pre-wrap">{message.content}</p>;
  const { financialImpact: impact } = response;
  return (
    <article className="max-w-2xl"><div className="mb-2 flex flex-wrap items-center gap-2"><Badge tone="info">{t(`recommendation.${response.recommendationType}`)}</Badge><span className="text-xs text-muted">{message.source === 'AI' ? t('confidence', { percent: percent(response.confidence) }) : t('fromEngine')}</span></div>
      <p className="whitespace-pre-wrap">{response.message}</p>
      {response.reasoning.length > 0 && <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-muted">{response.reasoning.map((r) => <li key={r}>{r}</li>)}</ul>}
      {response.warnings.length > 0 && <ul className="mt-3 grid gap-1.5 text-sm">{response.warnings.map((w) => <li key={w} className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />{w}</li>)}</ul>}
      <dl className="mt-4 grid grid-cols-3 gap-3 rounded-xl border bg-surface/40 p-3 text-sm">{([['currentBalance', impact.currentBalance], ['projectedBalance', impact.projectedBalance], ['safeToSpend', impact.safeToSpend]] as const).map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{t(key)}</dt><dd className="font-medium"><span className="money">{money(value)}</span></dd></div>)}</dl>
      {draft && <div className="mt-4 rounded-xl border border-accent/45 p-4"><p className="text-sm text-muted">{t('draftTitle')}</p><p className="mt-1 font-medium">{draft.name} · <span className="money">{money(draft.price)}</span></p>{draft.status === 'PENDING' ? <div className="mt-3 flex gap-2"><Button size="sm" loading={decide.isPending} onClick={() => decide.mutate('confirm')}>{t('draftConfirm')}</Button><Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate('dismiss')}>{t('draftDismiss')}</Button></div> : <p className="mt-2 text-sm text-muted">{draft.status === 'CONFIRMED' ? t('draftAdded') : t('draftDismissed')}</p>}</div>}
      {response.suggestedActions.some((a) => LINKS[a.actionType]) && <ul className="mt-4 grid gap-2 sm:grid-cols-2">{response.suggestedActions.map((a) => { const href = LINKS[a.actionType]; return href && <li key={a.title}><Link href={href} className="press block h-full rounded-xl border p-3 text-sm hover:bg-raised/50"><span className="font-medium">{a.title}</span><span className="mt-0.5 block text-muted">{a.description}</span></Link></li>; })}</ul>}
    </article>
  );
}
