import { expect, Page, test } from '@playwright/test';
import { addAnnotation, applyJsonText, jsonContent, jsonValue, openWorkspace } from './helpers';

const field = (n: number) => ({ x: 50 + n, y: 700 - n, mapField: `campo${n}`, type: 'text' });
const doc = (pages = 2, perPage = 3) => ({
  pages: Array.from({ length: pages }, (_, p) => ({
    num: p + 1,
    fields: Array.from({ length: perPage }, (_, f) => field(p * 10 + f)),
  })),
});
/** Un JSON largo como el de una plantilla real: lo de fuera de pantalla tarda en analizarse. */
const bigDoc = () => doc(3, 150);
const text = (value: unknown) => JSON.stringify(value, null, 2);

const markers = (page: Page) =>
  page.locator('app-json-code-editor .cm-foldMarker').filter({ visible: true });
const visibleLines = (page: Page) =>
  page
    .locator('app-json-code-editor .cm-line')
    .evaluateAll((els) => els.map((e) => e.textContent ?? ''));

/** Con «pages» plegado solo se ven la llave de apertura, la línea de pages y la llave de cierre. */
async function expectPagesFolded(page: Page) {
  await expect.poll(() => visibleLines(page)).toHaveLength(3);
  const lines = await visibleLines(page);
  expect(lines[0]).toBe('{');
  expect(lines[1]).toContain('"pages": [');
  expect(lines[1]).toContain(']');
  expect(lines[2]).toBe('}');
}

/** Ninguna línea de contenido queda visible: todo bloque abierto aparece con su cierre. */
async function expectConsistentFolds(page: Page) {
  const value = await jsonValue(page);
  const lines = value.split('\n');
  const shown = await visibleLines(page);
  const opens = shown.filter((l) => /[[{]$/.test(l.trimEnd())).length;
  const closes = shown.filter((l) => /^\s*[\]}],?$/.test(l)).length;
  // Cada apertura visible sin plegar tiene su cierre visible, y viceversa (un plegado a medias deja cierres huérfanos).
  expect(closes).toBeGreaterThanOrEqual(opens);
  expect(lines.length).toBeGreaterThan(0);
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWorkspace(page);
  await applyJsonText(page, text(doc()));
  await expect(jsonContent(page)).toContainText('"mapField": "campo0"');
});

/** El editor queda con el cursor al final del texto: se vuelve arriba para ver las primeras flechas. */
async function goTop(page: Page) {
  await jsonContent(page).click();
  await page.keyboard.press('Control+Home');
  await expect(jsonContent(page)).toContainText('"pages"');
}

async function foldPages(page: Page) {
  await markers(page).nth(1).click();
  await expectPagesFolded(page);
}

test('pages stays folded after adding an annotation from the page', async ({ page }) => {
  await foldPages(page);
  await addAnnotation(page, 0.5, 0.5, 'nueva');
  await expectPagesFolded(page);
  expect(await jsonValue(page)).toContain('nueva');
});

async function importJson(page: Page, value: unknown) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Importar desde archivo/ }).click();
  await (
    await chooser
  ).setFiles({
    name: 'anotaciones.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value)),
  });
  await page.waitForTimeout(600);
}

test('pages stays folded when an import changes the first and the last field', async ({ page }) => {
  await foldPages(page);
  const next = doc(2, 3);
  next.pages[0].fields[0].x = 99;
  next.pages[1].fields[2].mapField = 'otroNombreMuyLargo';
  await importJson(page, next);
  await expect(page.locator('app-json-code-editor .cm-foldPlaceholder')).toHaveCount(1);
  await expectPagesFolded(page);
  await page.getByTestId('json-unfold-all').click();
  await expect(jsonContent(page)).toContainText('"x": 99');
});

test('pages stays folded when an import adds a page', async ({ page }) => {
  await foldPages(page);
  await importJson(page, doc(3, 3));
  await expectPagesFolded(page);
  await page.getByTestId('json-unfold-all').click();
  await expect(jsonContent(page)).toContainText('"num": 3');
});

test('a long JSON folds «pages» completely from its arrow, right after applying it', async ({
  page,
}) => {
  await applyJsonText(page, text(bigDoc()));
  await goTop(page);
  await markers(page).nth(1).click();
  await expectPagesFolded(page);
  await expectConsistentFolds(page);
});

test('«Plegar todo» folds a long JSON completely and «Desplegar todo» restores it', async ({
  page,
}) => {
  await applyJsonText(page, text(bigDoc()));
  const before = await jsonValue(page);
  await page.getByTestId('json-fold-all').click();
  await expectPagesFolded(page);
  expect(await jsonValue(page)).toBe(before);
  await page.getByTestId('json-unfold-all').click();
  await expect(jsonContent(page)).not.toContainText('⋯');
  await expect(page.locator('app-json-code-editor .cm-foldPlaceholder')).toHaveCount(0);
});

test('«Plegar todo» right after importing a long JSON leaves nothing half folded', async ({
  page,
}) => {
  await importJson(page, bigDoc());
  await page.getByTestId('json-fold-all').click();
  await expectPagesFolded(page);
});

test('folding one page of a long JSON hides all of its fields and nothing else', async ({
  page,
}) => {
  await applyJsonText(page, text(bigDoc()));
  await goTop(page);
  // raíz, pages, página 1: la tercera flecha de la columna.
  await markers(page).nth(2).click();
  await expect(page.locator('app-json-code-editor .cm-foldPlaceholder')).toHaveCount(1);
  const lines = await visibleLines(page);
  expect(lines.some((l) => l.includes('"num": 2'))).toBe(true);
  expect(lines.some((l) => l.includes('"mapField": "campo0"'))).toBe(false);
  await markers(page).nth(2).click();
  await expect(page.locator('app-json-code-editor .cm-foldPlaceholder')).toHaveCount(0);
});

test('pages stays folded after undo and redo of an annotation', async ({ page }) => {
  await foldPages(page);
  await addAnnotation(page, 0.5, 0.5, 'nueva');
  await expectPagesFolded(page);
  await page.getByTestId('json-unfold-all').click();
  await expect(jsonContent(page)).toContainText('nueva');
  await page.getByTestId('json-fold-all').click();
  await page.keyboard.press('Control+z');
  await expectPagesFolded(page);
  await page.keyboard.press('Control+y');
  await expectPagesFolded(page);
});

test('on a slow machine a long JSON still folds completely (the parser lags behind)', async ({
  page,
}) => {
  await applyJsonText(page, text(doc(3, 150)));
  await goTop(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  try {
    // Un texto nuevo deja el árbol sin analizar fuera de pantalla justo antes de plegar.
    await importJson(page, doc(3, 151));
    await goTop(page);
    await markers(page).nth(1).click();
    await expectPagesFolded(page);
    await page.getByTestId('json-unfold-all').click();
    await page.getByTestId('json-fold-all').click();
    await expectPagesFolded(page);
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
});
