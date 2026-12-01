import { expect, test } from '@playwright/test';
import { EXAMPLE_JSON, exportItem, openWorkspace } from './helpers';
import { readFileSync } from 'node:fs';

test('downloads an annotated PDF and the JSON', async ({ page }) => {
  await openWorkspace(page);
  await expect(await exportItem(page, 'pdf')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('export-menu')).toBeHidden();

  await page.locator('input[type=file][accept="application/json"]').setInputFiles(EXAMPLE_JSON);
  const download = await exportItem(page, 'pdf');
  await expect(download).toBeEnabled();

  const [pdf] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(pdf.suggestedFilename()).toBe('annotated.pdf');
  const bytes = readFileSync((await pdf.path())!);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(readFileSync(EXAMPLE_JSON.replace('anotaciones-ejemplo.json', 'factura-ejemplo.pdf')).length);

  const [json] = await Promise.all([page.waitForEvent('download'), (await exportItem(page, 'json')).click()]);
  expect(json.suggestedFilename()).toBe('coords.json');
});
