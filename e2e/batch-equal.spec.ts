import { expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { EXAMPLE_JSON, EXAMPLE_PDF, stubAnalytics } from './helpers';

const pdf = readFileSync(EXAMPLE_PDF);
const json = readFileSync(EXAMPLE_JSON);
const file = (name: string, buffer: Buffer, mimeType: string) => ({ name, mimeType, buffer });

/** Three copies of the same PDF with different names; only factura-0331 has a template. */
async function openPanel(page: Page) {
  await stubAnalytics(page);
  await page.goto('/landing');
  await page
    .locator('input[type=file]')
    .setInputFiles(
      ['factura-0331', 'factura-0332', 'factura-0333'].map((n) =>
        file(`${n}.pdf`, pdf, 'application/pdf'),
      ),
    );
  await page.waitForURL('**/lote');
  await page.getByTestId('next-templates').click();
  await page
    .getByTestId('input-templates')
    .setInputFiles(file('factura-0331.json', json, 'application/json'));
  await page.getByTestId('open-panel').click();
  await expect(page.getByTestId('panel-item')).toHaveCount(3);
}

test('identical PDFs get a chip and the «Por iguales» view lists the family', async ({ page }) => {
  await openPanel(page);
  await expect(page.getByTestId('row-equal')).toHaveCount(3);
  await expect(page.getByTestId('row-equal').first()).toContainText('Familia');

  await page.getByTestId('view-families').click();
  const family = page.getByTestId('family');
  await expect(family).toHaveCount(1);
  await expect(family).toContainText('3 idénticos');
  await expect(page.getByTestId('family-member')).toHaveCount(3);
  await expect(page.getByTestId('family-copy')).toContainText('Copiar a los 2 que faltan');

  await page.getByTestId('view-families').click();
  await expect(page.getByTestId('panel-grid')).toBeVisible();
});

test('«Copiar del igual» fills the PDFs without fields and can be undone', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await page.getByTestId('select-all').check();
  const copy = page.getByTestId('bulk-equal');
  await expect(copy).toContainText('2 / 3');
  await copy.click();
  await expect(page.getByTestId('bulk-undo')).toContainText('copiadas en 2 PDF');
  await expect(page.getByTestId('bulk-equal')).toContainText('0 / 3');

  await page.getByTestId('bulk-undo-btn').click();
  await expect(page.getByTestId('bulk-equal')).toContainText('2 / 3');
});

test('the family button copies to the ones that miss it', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-families').click();
  await page.getByTestId('family-copy').click();
  await expect(page.getByTestId('family-done')).toBeVisible();
  await expect(page.getByTestId('family-copy')).toHaveCount(0);
});

test('the editor offers to copy the annotations of the identical PDF', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('panel-item').filter({ hasText: 'factura-0332.pdf' }).click();
  await page.waitForURL('**/workspace**');
  const offer = page.getByTestId('equal-offer');
  await expect(offer).toBeVisible();
  await expect(offer).toContainText('factura-0331.pdf');
  await page.getByTestId('equal-copy').click();
  await expect(offer).toHaveCount(0);
  await expect(page.locator('.annotation').first()).toBeVisible();
  await expect(page.locator('.toast')).toContainText('copiados de factura-0331.pdf');
});

test('«Por iguales» follows the search and the copy only touches what is shown', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-families').click();
  await page.getByPlaceholder('Buscar por nombre').fill('0332');
  await expect(page.getByTestId('family-member')).toHaveCount(1);
  await expect(page.getByTestId('family-copy')).toContainText('Copiar a los 1 que faltan');
  await page.getByTestId('family-copy').click();
  await expect(page.getByTestId('bulk-undo')).toContainText('1 PDF');
  await page.getByPlaceholder('Buscar por nombre').fill('');
  await expect(page.getByTestId('family-copy')).toContainText('Copiar a los 1 que faltan');
});
