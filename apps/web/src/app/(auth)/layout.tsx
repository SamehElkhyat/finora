import Link from 'next/link';
import type { ReactNode } from 'react';
import { LocaleToggle } from '@/components/locale-toggle';
import { Logo } from '@/components/logo';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between p-4 sm:px-8"><Link href="/" aria-label="Finora"><Logo /></Link><LocaleToggle /></header>
      <main className="grid flex-1 place-items-center px-4 pt-4 pb-16"><div className="card w-full max-w-md p-6 sm:p-8">{children}</div></main>
    </div>
  );
}
