import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const button = cva('press inline-flex shrink-0 items-center justify-center gap-2 rounded-[0.6rem] font-medium whitespace-nowrap disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0', {
  variants: {
    variant: {
      primary: 'bg-primary text-primary-ink hover:bg-primary/88', secondary: 'border bg-surface text-foreground hover:bg-raised', ghost: 'text-muted hover:bg-raised hover:text-foreground',
      danger: 'border border-danger/40 text-danger hover:bg-danger/12',
    },
    size: { md: 'h-10 px-4 text-sm', sm: 'h-8 px-3 text-[0.8125rem]', icon: 'size-9', lg: 'h-12 px-6 text-base' },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});
export function Button({ variant, size, className, asChild, loading, disabled, children, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof button> & { asChild?: boolean; loading?: boolean }) {
  const classes = cn(button({ variant, size }), className);
  if (asChild) return <Slot.Root className={classes} {...props}>{children}</Slot.Root>;
  return <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>{loading && <LoaderCircle className="animate-spin" aria-hidden />}{children}</button>;
}
