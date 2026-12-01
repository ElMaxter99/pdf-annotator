import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addAnnotation, EXAMPLE_PDF, openWorkspace, stubAnalytics } from './helpers';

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
  // B is loaded in the same editor: it starts without the fields of the original (those are the reference).
  await expect(page.locator('.annotation')).toHaveCount(0);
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

test('«Añadir versión nueva…» turns the open PDF into the original of a pair without starting over', async ({ page }) => {
  await openWorkspace(page, { tab: 'Documento' });
  await addAnnotation(page, 0.4, 0.3, 'cliente.nombre');
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('add-version').click();
  await (await chooser).setFiles(file('factura-v2.pdf'));
  await page.waitForURL('**/workspace?lote=*');
  await expect(page.getByTestId('batch-position')).toHaveText('1 de 1');
  await expect(page.getByTestId('mode-split')).toBeVisible();
});
