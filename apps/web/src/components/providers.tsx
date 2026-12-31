'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Direction, Tooltip } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { ApiRequestError } from '@/lib/api';

export function Providers({ children, dir, nonce }: { children: ReactNode; dir: 'ltr' | 'rtl'; nonce: string | undefined }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 15_000, retry: (count, error) => count < 2 && !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) } },
  }));
  return (
    <QueryClientProvider client={client}>
      <Direction.Provider dir={dir}>
        <MotionConfig reducedMotion="user" {...(nonce ? { nonce } : {})}>
          <Tooltip.Provider delayDuration={350}>{children}</Tooltip.Provider>
        </MotionConfig>
        <Toaster dir={dir} position={dir === 'rtl' ? 'bottom-left' : 'bottom-right'} toastOptions={{ style: { background: 'var(--raised)', color: 'var(--foreground)', border: '1px solid var(--border)', fontFamily: 'var(--font-sans)' } }} />
      </Direction.Provider>
    </QueryClientProvider>
  );
}
