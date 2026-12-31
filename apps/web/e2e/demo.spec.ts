// Playwright E2E specification for JalDrishti.
// Requires running web app (VITE_USE_FIREBASE_EMULATORS=true) + Firebase emulators + simulator.
// Run with: npx playwright test apps/web/e2e/demo.spec.ts
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';
const OP_EMAIL = process.env.E2E_OPERATOR_EMAIL ?? 'operator@example.com';
const OP_PASSWORD = process.env.E2E_OPERATOR_PASSWORD ?? 'operator-pass';

test.describe('JalDrishti End-to-End Hackathon Flows', () => {
  test('login -> live update -> species switch -> feed -> forced crash -> alert -> audit -> offline', async ({
    page,
  }) => {
    // 1. Login
    await page.goto(`${BASE_URL}/login`);
    await page.getByLabel('Email').fill(OP_EMAIL);
    await page.getByLabel('Password').fill(OP_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(`${BASE_URL}/`);

    // 2. Select sim_tank & verify live SIMULATED update
    await page.locator('#node-selector').selectOption('sim_tank');
    await expect(page.getByText(/Simulated telemetry active/)).toBeVisible();

    // 3. Species switch
    await page.locator('#species-selector').selectOption('rohu_catla');
    await page.getByRole('button', { name: 'Confirm & Sync' }).click();

    // 4. Feed log
    await page.goto(`${BASE_URL}/feed`);
    await page.getByRole('button', { name: 'Log and protect' }).click();

    // 5. Forced DO crash via Demo Panel
    await page.goto(`${BASE_URL}/`);
    await page.getByLabel('Scenario').selectOption('do_crash');
    await page.getByRole('button', { name: 'Apply Scenario' }).click();

    // 6. Alerts & Action Audit
    await page.goto(`${BASE_URL}/alerts`);
    await expect(page.getByText('Active & Recent Alerts')).toBeVisible();
    await expect(page.getByText('Relay Action Audit Trail')).toBeVisible();

    // 7. Offline (internet_drop)
    await page.goto(`${BASE_URL}/`);
    await page.getByLabel('Scenario').selectOption('internet_drop');
    await page.getByRole('button', { name: 'Apply Scenario' }).click();
  });
});
