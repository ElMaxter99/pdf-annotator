import { expect, test } from '@playwright/test';
import { applyJsonText, openWorkspace, jsonValue } from './helpers';

const FIELDS = {
  pages: [
    {
      num: 1,
      fields: [
        { x: 100, y: 700, mapField: 'contrato.intervinientes[0].condicion.esTitular', type: 'check' },
        { x: 100, y: 600, mapField: 'holder[0].fullname', type: 'text' },
        { x: 100, y: 500, mapField: 'general.data.holder[1].address.postalCode.value', type: 'text' },
      ],
    },
  ],
};

test.beforeEach(async ({ page }) => {
  await openWorkspace(page, { view: 'Muestra' });
  await applyJsonText(page, FIELDS);
});

test('apagado por defecto: sin marcas', async ({ page }) => {
  await expect(page.locator('.coord-mark')).toHaveCount(0);
});

test('el interruptor del visor marca cada anotación con su número y no cambia el JSON', async ({ page }) => {
  const before = await jsonValue(page);
  await page.getByTestId('coordmarks-toggle').check();
  await expect(page.locator('.annotation > .coord-mark')).toHaveCount(3);
  await expect(page.locator('.coord-mark__num')).toHaveText(['1', '2', '3']);
  expect(await jsonValue(page)).toBe(before);
});

test('el atajo M enciende y apaga las marcas', async ({ page }) => {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('m');
  await expect(page.locator('.coord-mark')).toHaveCount(3);
  await page.keyboard.press('m');
  await expect(page.locator('.coord-mark')).toHaveCount(0);
});

test('el selector «En» deja las marcas solo donde se pide', async ({ page }) => {
  await page.getByTestId('coordmarks-toggle').check();
  await page.getByTestId('maplabel-where-a').click();
  await expect(page.locator('.annotation .coord-mark')).toHaveCount(0);
  await page.getByTestId('maplabel-where-b').click();
  await expect(page.locator('.annotation > .coord-mark')).toHaveCount(3);
  await page.getByTestId('maplabel-where-none').click();
  await expect(page.locator('.coord-mark')).toHaveCount(0);
  await expect(page.locator('.annotation[tabindex]')).toHaveCount(0);
});

test('con las marcas, el cuadro lleva el número y el mapField completo aunque se pinte X', async ({ page }) => {
  await page.getByTestId('coordmarks-toggle').check();
  await page.locator('.annotation').nth(2).hover();
  const tip = page.getByTestId('maplabel-tip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('general.data.holder[1].address.postalCode.value');
  await expect(tip).toContainText('3 ·');
  await expect(page.locator('.annotation.coord-hot')).toHaveCount(1);
});
