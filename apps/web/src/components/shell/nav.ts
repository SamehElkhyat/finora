import { ArrowLeftRight, CalendarRange, ChartNoAxesColumn, FlaskConical, Heart, House, LayoutDashboard, PiggyBank, Settings, ShoppingBag, Sparkles, Wallet } from 'lucide-react';

export const NAV = [
  { key: null, items: [{ href: '/dashboard', key: 'dashboard', icon: LayoutDashboard }] },
  { key: 'money', items: [{ href: '/budget', key: 'budget', icon: Wallet }, { href: '/transactions', key: 'transactions', icon: ArrowLeftRight }, { href: '/expenses', key: 'expenses', icon: House }] },
  { key: 'planning', items: [
    { href: '/shopping', key: 'shopping', icon: ShoppingBag }, { href: '/wishlist', key: 'wishlist', icon: Heart }, { href: '/plan', key: 'plan', icon: CalendarRange },
    { href: '/goals', key: 'goals', icon: PiggyBank }, { href: '/simulator', key: 'simulator', icon: FlaskConical },
  ] },
  { key: 'guidance', items: [{ href: '/advisor', key: 'advisor', icon: Sparkles }, { href: '/insights', key: 'insights', icon: ChartNoAxesColumn }, { href: '/settings', key: 'settings', icon: Settings }] },
] as const;
