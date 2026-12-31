import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
// Browser features jsdom does not provide and Radix or Recharts expect.
class Observer { observe() { /* no layout in jsdom */ } unobserve() { /* no layout in jsdom */ } disconnect() { /* no layout in jsdom */ } }
Object.assign(globalThis, { ResizeObserver: Observer, IntersectionObserver: Observer });
Object.assign(Element.prototype, { hasPointerCapture: () => false, scrollIntoView: () => undefined });
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/preferences', () => ({ rememberLocale: vi.fn(() => Promise.resolve()), rememberTheme: vi.fn(() => Promise.resolve()) }));
