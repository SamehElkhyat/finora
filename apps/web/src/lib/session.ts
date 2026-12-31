'use client';
import type { UserDto } from '@finora/contracts';
import { api } from './api';
import { rememberLocale, rememberTheme } from './preferences';

/** After sign-in the account's saved language and theme win over whatever this browser had. */
export async function enterApp() {
  const me = await api.get<UserDto>('/users/me');
  await rememberLocale(me.preferences.locale);
  await rememberTheme(me.preferences.theme);
  // A full load drops every trace of a previous user's cached data.
  window.location.assign(me.onboarded ? '/dashboard' : '/onboarding');
}
export async function leaveApp() {
  await api.post('/auth/logout').catch(() => undefined);
  window.location.assign('/login');
}
