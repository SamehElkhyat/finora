import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'journey-password-1';
/** Every test owns a new account, so tests never see each other's records. */
export async function register(page: Page, name = 'Mona Adel') {
  await page.goto('/register');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(`e2e-${crypto.randomUUID()}@example.com`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Start with the basics' })).toBeVisible();
}
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
export async function onboard(page: Page) {
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.click();
  await page.getByLabel('Monthly salary').fill('30,000');
  await page.getByLabel('Next payday').first().fill(inDays(10));
  await next.click();
  await page.getByLabel('Cash').fill('2000');
  await page.getByLabel('Bank').fill('45000');
  await page.getByLabel('Savings').fill('10000');
  await next.click();
  await page.getByLabel('Rent').fill('8000');
  await page.getByLabel('Food & groceries').fill('6000');
  await page.getByLabel('Next due date').first().fill(inDays(5));
  await next.click();
  await next.click();
  await page.getByLabel('Reserve amount').fill('15000');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page.getByRole('heading', { name: 'Safe to spend' })).toBeVisible();
}
export const signIn = async (page: Page) => { await register(page); await onboard(page); };
