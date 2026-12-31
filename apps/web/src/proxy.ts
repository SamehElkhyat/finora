import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_HINT_COOKIE } from '@/lib/constants';

const PUBLIC = new Set(['/', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email']);
const GUEST_ONLY = new Set(['/', '/login', '/register']);

/** Picks the right page for visitors and members. Real authorization happens in the API on every request. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_HINT_COOKIE);
  if (!hasSession && !PUBLIC.has(pathname)) return NextResponse.redirect(new URL('/login', request.url));
  if (hasSession && GUEST_ONLY.has(pathname)) return NextResponse.redirect(new URL('/dashboard', request.url));

  const nonce = btoa(crypto.randomUUID());
  const isDev = process.env.NODE_ENV === 'development';
  const policy = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data:", "font-src 'self'", `connect-src 'self'${isDev ? ' ws:' : ''}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}
export const config = { matcher: ['/((?!api/|_next/static|_next/image|favicon.ico|icon.svg).*)'] };
