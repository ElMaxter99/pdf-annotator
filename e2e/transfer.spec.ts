import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { EXAMPLE_PDF, stubAnalytics } from './helpers';

const pdf = readFileSync(EXAMPLE_PDF);
const file = (name: string) => ({ name, mimeType: 'application/pdf', buffer: pdf });

test('landing offers the three intentions and the transfer door', async ({ page }) => {
  await stubAnalytics(page);
  await page.goto('/landing');
  await expect(page.getByTestId('landing-intents').locator('.landing__intent')).toHaveCount(3);
  await page.getByTestId('intent-transfer').click();
  await page.waitForURL('**/traslado');
  await expect(page.getByTestId('transfer-start')).toBeDisabled();
});

test('two PDFs dropped on the landing ask what they are and «original y versión nueva» opens the editor comparing them', async ({
  page,
}) => {
  await stubAnalytics(page);
  await page.goto('/landing');
  await page.locator('input[type=file]').setInputFiles([file('factura-v1.pdf'), file('factura-v2.pdf')]);
  await expect(page.getByTestId('pair-ask')).toContainText('factura-v1.pdf');
  await page.getByTestId('pair-ask-version').click();
  await page.waitForURL('**/workspace?lote=*');
  await expect(page.getByTestId('batch-position')).toHaveText('1 de 1');
  await expect(page.getByTestId('mode-split')).toBeVisible();
});

test('the transfer page starts with an original and a new version', async ({ page }) => {
  await stubAnalytics(page);
  await page.goto('/traslado');
  await page.getByTestId('transfer-input-original').setInputFiles(file('factura-v1.pdf'));
  await expect(page.getByTestId('transfer-start')).toBeDisabled();
  await page.getByTestId('transfer-input-next').setInputFiles(file('factura-v2.pdf'));
  await expect(page.getByTestId('transfer-start')).toBeEnabled();
  await page.getByTestId('transfer-start').click();
  await page.waitForURL('**/workspace?lote=*');
  await expect(page.getByTestId('back-to-batch')).toBeVisible();
});
