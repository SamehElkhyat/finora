'use server';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, THEME_COOKIE } from './constants';

const options = { path: '/', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' as const };
/** Cookies let the server render the right language, direction and theme without a flash. */
export async function rememberLocale(locale: 'en' | 'ar') { (await cookies()).set(LOCALE_COOKIE, locale === 'ar' ? 'ar' : 'en', options); }
export async function rememberTheme(theme: 'dark' | 'light' | 'system') { (await cookies()).set(THEME_COOKIE, theme, options); }
