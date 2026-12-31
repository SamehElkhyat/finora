'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations, type Messages } from 'next-intl';
import { Slider as RadixSlider, Switch as RadixSwitch } from 'radix-ui';
import { useId, useRef, type ComponentProps, type ReactNode } from 'react';
import { Controller, FormProvider, useForm, useFormContext, type DefaultValues, type FieldValues, type Resolver } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ApiRequestError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useErrorText, useFormat } from '@/lib/hooks';

type Schema = z.ZodType<FieldValues, FieldValues>;
interface FormProps<S extends Schema> {
  schema: S; defaults: DefaultValues<z.input<S>>; submit: string; children: ReactNode; className?: string; footer?: ReactNode;
  /** The key stays the same while the form is retried, so a double submit cannot record money twice. */
  onSubmit: (values: z.output<S>, idempotencyKey: string) => Promise<unknown>;
}
/** Validates with the API's own schema and puts server-side field errors next to their fields. */
export function Form<S extends Schema>({ schema, defaults, submit, children, onSubmit, className, footer }: FormProps<S>) {
  const form = useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(schema) as unknown as Resolver<z.input<S>, unknown, z.output<S>>, defaultValues: defaults });
  const describe = useErrorText();
  const key = useRef<string | null>(null);
  const submitValues = async (values: z.output<S>) => {
    key.current ??= crypto.randomUUID();
    try {
      await onSubmit(values, key.current);
      key.current = null;
    } catch (error) {
      const fields = error instanceof ApiRequestError ? Object.entries(error.fields) : [];
      // The request itself was rejected, so a corrected one is a new operation.
      if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) key.current = null;
      fields.forEach(([name, message]) => form.setError(name as never, { message }));
      if (!fields.length) toast.error(describe(error));
    }
  };
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={(event) => { event.stopPropagation(); void form.handleSubmit(submitValues)(event); }} className={cn('grid gap-4', className)}>
        {children}
        <div className="mt-1 flex items-center justify-end gap-2">{footer}<Button type="submit" loading={form.formState.isSubmitting}>{submit}</Button></div>
      </form>
    </FormProvider>
  );
}

const errorAt = (errors: unknown, name: string): string | undefined => {
  const found = name.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], errors) as { message?: string } | undefined;
  return found?.message;
};
function useField(name: string) {
  const { formState: { errors } } = useFormContext();
  const t = useTranslations('validation');
  const id = useId();
  const code = errorAt(errors, name) as keyof Messages['validation'] | undefined;
  return { id, error: code ? (t.has(code) ? t(code) : t('invalid')) : undefined };
}
export function FieldShell({ id, label, hint, error, children, className }: { id: string; label: string; hint?: string | undefined; error?: string | undefined; children: ReactNode; className?: string | undefined }) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>{children}
      {error ? <p id={`${id}-note`} role="alert" className="text-xs text-danger">{error}</p> : hint && <p id={`${id}-note`} className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
interface FieldProps { name: string; label: string; hint?: string; className?: string }
const describedBy = (id: string, note: string | undefined) => (note ? { 'aria-describedby': `${id}-note` } : {});
const emptyToNull = (value: unknown) => (value === '' ? null : value);

/** `keepEmpty` is for fields whose schema wants an empty string rather than null. */
export function TextField({ name, label, hint, className, keepEmpty, ...input }: FieldProps & { keepEmpty?: boolean } & Omit<ComponentProps<'input'>, 'name'>) {
  const { register } = useFormContext();
  const { id, error } = useField(name);
  return <FieldShell {...{ id, label, hint, error, className }}><input id={id} className="field" aria-invalid={Boolean(error)} {...describedBy(id, error ?? hint)} {...input} {...register(name, keepEmpty ? {} : { setValueAs: emptyToNull })} /></FieldShell>;
}
export const DateField = (props: FieldProps & { min?: string; max?: string }) => <TextField type="date" {...props} />;
export function TextareaField({ name, label, hint, className }: FieldProps) {
  const { register } = useFormContext();
  const { id, error } = useField(name);
  return <FieldShell {...{ id, label, hint, error, className }}><textarea id={id} rows={2} className="field resize-y" aria-invalid={Boolean(error)} {...register(name, { setValueAs: emptyToNull })} /></FieldShell>;
}
/** Accepts Arabic digits and thousands separators; the form always holds a plain decimal string. */
export const normaliseAmount = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  const plain = value.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\u066B/g, '.').replace(/[,\u066C\s]/g, '');
  return plain === '' ? null : plain;
};
export function MoneyField({ name, label, hint, className, currency: override }: FieldProps & { currency?: string }) {
  const { register } = useFormContext();
  const format = useFormat();
  const currency = override ?? format.currency;
  const { id, error } = useField(name);
  return (
    <FieldShell {...{ id, label, hint, error, className }}>
      <div className="relative" dir="ltr"><input id={id} inputMode="decimal" autoComplete="off" placeholder="0" className="field nums pe-14" aria-invalid={Boolean(error)} {...describedBy(id, error ?? hint)} {...register(name, { setValueAs: normaliseAmount })} />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-muted">{currency}</span></div>
    </FieldShell>
  );
}
export interface Option { value: string; label: string }
export function SelectField({ name, label, hint, className, options, placeholder, numeric }: FieldProps & { options: Option[]; placeholder?: string; numeric?: boolean }) {
  const { register } = useFormContext();
  const { id, error } = useField(name);
  return (
    <FieldShell {...{ id, label, hint, error, className }}>
      <select id={id} className="field" aria-invalid={Boolean(error)} {...describedBy(id, error ?? hint)} {...register(name, { setValueAs: (v: unknown) => (v === '' ? null : numeric ? Number(v) : v) })}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </FieldShell>
  );
}
export function NumberField({ name, label, hint, className, ...input }: FieldProps & { min?: number; max?: number; step?: number }) {
  const { register } = useFormContext();
  const { id, error } = useField(name);
  return <FieldShell {...{ id, label, hint, error, className }}><input id={id} type="number" className="field nums" aria-invalid={Boolean(error)} {...input} {...register(name, { setValueAs: (v: unknown) => (v === '' || v === null ? null : Number(v)) })} /></FieldShell>;
}
export function SliderField({ name, label, hint, className }: FieldProps) {
  const { control } = useFormContext();
  const { number } = useFormat();
  const { id, error } = useField(name);
  return (
    <Controller name={name} control={control} render={({ field }) => (
      <div className={cn('grid gap-2', className)}>
        <div className="flex justify-between text-sm"><span id={id} className="font-medium">{label}</span><span className="nums text-muted">{number(Number(field.value ?? 0))}</span></div>
        <Slider value={Number(field.value ?? 0)} onChange={field.onChange} labelledBy={id} />{error && <p role="alert" className="text-xs text-danger">{error}</p>}{hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
    )} />
  );
}
export function Slider({ value, onChange, labelledBy, max = 100, step = 5 }: { value: number; onChange: (value: number) => void; labelledBy: string; max?: number; step?: number }) {
  return (
    <RadixSlider.Root value={[value]} max={max} step={step} onValueChange={([next]) => onChange(next ?? 0)} className="relative flex h-5 w-full touch-none items-center">
      <RadixSlider.Track className="relative h-1.5 grow rounded-full bg-raised"><RadixSlider.Range className="absolute h-full rounded-full bg-primary" /></RadixSlider.Track>
      <RadixSlider.Thumb aria-labelledby={labelledBy} className="block size-5 rounded-full border-2 border-primary bg-background" />
    </RadixSlider.Root>
  );
}
export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; hint?: string | undefined; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div><label htmlFor={id} className="text-sm font-medium">{label}</label>{hint && <p className="text-xs text-muted">{hint}</p>}</div>
      <RadixSwitch.Root id={id} checked={checked} onCheckedChange={onChange} disabled={disabled ?? false} className="h-6 w-11 shrink-0 rounded-full border bg-raised p-0.5 transition-colors data-[state=checked]:bg-primary">
        <RadixSwitch.Thumb className="block size-4.5 rounded-full bg-white transition-transform duration-150 ease-out-strong data-[state=checked]:translate-x-5 rtl:data-[state=checked]:-translate-x-5" />
      </RadixSwitch.Root>
    </div>
  );
}
export function SwitchField({ name, label, hint }: FieldProps) {
  const { control } = useFormContext();
  return <Controller name={name} control={control} render={({ field }) => <Toggle checked={Boolean(field.value)} onChange={field.onChange} label={label} hint={hint} />} />;
}
