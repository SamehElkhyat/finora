'use client';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AlertDialog, Dialog as RadixDialog, DropdownMenu, Popover as RadixPopover, Tooltip as RadixTooltip } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './button';

const OVERLAY = 'anim-overlay fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px]';
export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string | undefined; children: ReactNode; wide?: boolean }) {
  const t = useTranslations('common');
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={cn(OVERLAY, 'grid place-items-end overflow-y-auto sm:place-items-center sm:p-6')}>
          <RadixDialog.Content {...(description ? {} : { 'aria-describedby': undefined })} className={cn('anim-dialog card relative w-full rounded-b-none p-5 sm:rounded-b-card sm:p-6', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
            <RadixDialog.Title className="pe-10 text-lg font-semibold">{title}</RadixDialog.Title>
            {description && <RadixDialog.Description className="mt-1 text-sm text-muted">{description}</RadixDialog.Description>}
            <div className="mt-5">{children}</div>
            <RadixDialog.Close asChild><Button variant="ghost" size="icon" className="absolute end-3 top-3" aria-label={t('close')}><X /></Button></RadixDialog.Close>
          </RadixDialog.Content>
        </RadixDialog.Overlay>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
export function ConfirmDialog({ open, onOpenChange, title, body, action, onConfirm, loading, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; body: string; action: string; onConfirm: () => void; loading?: boolean; children?: ReactNode }) {
  const t = useTranslations('common');
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={cn(OVERLAY, 'grid place-items-center p-4')}>
          <AlertDialog.Content className="anim-dialog card w-full max-w-md p-6">
            <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-sm text-muted">{body}</AlertDialog.Description>
            {children}
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Cancel asChild><Button variant="secondary">{t('cancel')}</Button></AlertDialog.Cancel>
              <Button variant="danger" loading={loading ?? false} onClick={onConfirm}>{action}</Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={6} className="anim-pop z-50 min-w-44 origin-(--radix-dropdown-menu-content-transform-origin) rounded-xl border bg-surface p-1.5 shadow-card">{children}</DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function MenuItem({ className, danger, ...props }: ComponentProps<typeof DropdownMenu.Item> & { danger?: boolean }) {
  return <DropdownMenu.Item className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none data-disabled:opacity-50 data-highlighted:bg-raised [&_svg]:size-4 [&_svg]:text-muted', danger && 'text-danger [&_svg]:text-danger', className)} {...props} />;
}
export function Popover({ trigger, children, className }: { trigger: ReactNode; children: ReactNode; className?: string }) {
  return (
    <RadixPopover.Root>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal><RadixPopover.Content align="end" sideOffset={8} collisionPadding={12} className={cn('anim-pop z-50 origin-(--radix-popover-content-transform-origin) rounded-xl border bg-surface shadow-card', className)}>{children}</RadixPopover.Content></RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal><RadixTooltip.Content sideOffset={6} collisionPadding={10} className="z-50 max-w-72 rounded-lg border bg-raised px-3 py-2 text-xs shadow-card">{label}</RadixTooltip.Content></RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
