import { expect, test } from '@playwright/test';
import { onboard, register, signIn } from './helpers';

test('a new user goes from sign-up to a funded plan', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(error.message));
  await register(page);
  await onboard(page);

  await test.step('add income', async () => {
    await page.getByRole('link', { name: 'My Budget' }).click();
    await page.getByRole('button', { name: 'Add income' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('Tutoring');
    await dialog.getByLabel('Amount').fill('4000');
    await dialog.getByRole('button', { name: 'Save income' }).click();
    await expect(page.getByText('Tutoring')).toBeVisible();
  });
  await test.step('add an essential expense', async () => {
    await page.getByRole('link', { name: 'Essential Expenses' }).click();
    await page.getByRole('button', { name: 'Add regular expense' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('This field is required.').first()).toBeVisible();
    await dialog.getByLabel('Name').fill('Home internet');
    await dialog.getByLabel('Amount').fill('600');
    await dialog.getByLabel('Category').selectOption({ label: 'Internet' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Home internet').first()).toBeVisible();
  });
  await test.step('add a wishlist item', async () => {
    await page.getByRole('link', { name: 'Wishlist' }).click();
    await page.getByRole('button', { name: 'Add item' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('Laptop');
    await dialog.getByLabel('Price', { exact: true }).fill('40000');
    await dialog.getByRole('button', { name: 'Save item' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Laptop' })).toBeVisible();
  });
  await test.step('generate and accept a plan', async () => {
    await page.getByRole('link', { name: 'Shopping Planner' }).first().click();
    await page.getByRole('button', { name: 'Create plan' }).click();
    await expect(page.getByRole('heading', { name: 'Buying order' })).toBeVisible();
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page.getByText('Accepted', { exact: true })).toBeVisible();
  });
  await test.step('evaluate an expensive purchase', async () => {
    await page.getByLabel('Name').fill('Gaming console');
    await page.getByLabel('Price', { exact: true }).fill('900000');
    await page.getByRole('button', { name: 'Check it' }).click();
    await expect(page.getByText(/^(Not recommended|Find a cheaper option)$/)).toBeVisible();
  });
  await test.step('simulate buying now', async () => {
    await page.getByRole('link', { name: 'Financial Simulator' }).click();
    await page.getByRole('combobox', { name: 'Wishlist item', exact: true }).selectOption({ label: 'Laptop' });
    await expect(page.getByLabel('Amount')).toHaveValue('40000.00');
    await page.getByRole('button', { name: 'Add change' }).click();
    await page.getByRole('button', { name: 'Run scenario' }).click();
    await expect(page.getByRole('heading', { name: 'Side by side' })).toBeVisible();
    await expect(page.getByText(/short of what your commitments need|nothing left that is safe/)).toBeVisible();
  });
  await test.step('create a savings goal and add money', async () => {
    await page.getByRole('link', { name: 'Savings Goals' }).click();
    await page.getByRole('button', { name: 'Create goal' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('Holiday');
    await dialog.getByLabel('Target amount').fill('12000');
    await dialog.getByLabel('Monthly amount').fill('1000');
    await dialog.getByRole('button', { name: 'Save goal' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Add money' }).click();
    await page.getByRole('dialog').getByLabel('Amount').fill('500');
    await page.getByRole('dialog').getByRole('button', { name: 'Add money' }).click();
    await expect(page.getByText('EGP 500', { exact: false }).first()).toBeVisible();
  });
  await test.step('record spending and review insights', async () => {
    await page.keyboard.press('Control+k');
    await page.getByRole('option', { name: 'Add expense' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Amount').fill('750');
    await dialog.getByLabel('Category').selectOption({ label: 'Food & groceries' });
    await dialog.getByLabel('Description').fill('Weekly groceries');
    await dialog.getByRole('button', { name: 'Save transaction' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('link', { name: 'Insights & Reports' }).click();
    await expect(page.getByRole('heading', { name: 'Financial health' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Income and expenses' })).toBeVisible();
    await page.getByRole('link', { name: 'Transactions' }).click();
    await expect(page.getByText('Weekly groceries')).toBeVisible();
  });
  expect(problems).toEqual([]);
});

test('signed-out visitors are sent to log in, and logging out ends the session', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);
  await signIn(page);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/transactions');
  await expect(page).toHaveURL(/\/login/);
});

test('the advisor answers from the engine and links to a page', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'AI Advisor' }).click();
  await expect(page.getByText('Built-in answers, no AI')).toBeVisible();
  await page.getByRole('button', { name: 'How much can I safely spend?' }).click();
  await expect(page.getByText('From the calculation engine')).toBeVisible();
});

test('Arabic is right-to-left, translated and remembered', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'آمن للإنفاق' })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await page.getByRole('link', { name: 'المعاملات', exact: true }).click();
  await page.getByRole('button', { name: 'إضافة معاملة' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ المعاملة' }).click();
  await expect(page.getByRole('dialog').getByText('هذا الحقل مطلوب.').first()).toBeVisible();
  await page.getByRole('dialog').getByLabel('المبلغ').fill('٢٥٠');
  await page.getByRole('dialog').getByLabel('الفئة').selectOption({ label: 'المواصلات' });
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ المعاملة' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('nothing overflows sideways on a phone', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 375, height: 760 });
  for (const path of ['dashboard', 'budget', 'transactions', 'expenses', 'shopping', 'wishlist', 'plan', 'goals', 'advisor', 'simulator', 'insights', 'settings', 'settings?tab=accounts', 'settings?tab=planning', 'settings?tab=security']) {
    await page.goto(`/${path}`);
    await expect(page.locator('main h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Wishlist' }).click();
  await expect(page).toHaveURL(/wishlist/);
});
