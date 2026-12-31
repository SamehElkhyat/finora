export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-semibold" dir="ltr">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden><rect width="32" height="32" rx="9" fill="var(--primary)" /><path d="M10.500 24V10.500a1.500 1.500 0 0 1 1.500-1.500H22" fill="none" stroke="#fff" strokeWidth="3.200" strokeLinecap="round" /><path d="M10.500 16.800H18" stroke="#fff" strokeWidth="3.200" strokeLinecap="round" /><circle cx="22" cy="22.500" r="2.300" fill="#fff" /></svg>
      {!compact && <span className="text-lg tracking-tight">Finora</span>}
    </span>
  );
}
