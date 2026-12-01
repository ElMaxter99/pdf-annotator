import { expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { EXAMPLE_JSON, EXAMPLE_PDF, stubAnalytics, openLote } from './helpers';

const pdf = readFileSync(EXAMPLE_PDF);
const json = readFileSync(EXAMPLE_JSON);
const FIELDS = JSON.parse(json.toString()).pages[0].fields.length as number;

const file = (name: string, buffer: Buffer, mimeType: string) => ({ name, mimeType, buffer });

/** Drops two PDFs on the landing: several documents start the batch steps. */
async function startSteps(page: Page) {
  await stubAnalytics(page);
  await page.goto('/landing');
  await page
    .locator('input[type=file]')
    .setInputFiles([
      file('factura-0331.pdf', pdf, 'application/pdf'),
      file('factura-0332.pdf', pdf, 'application/pdf'),
    ]);
  await page.getByTestId('pair-ask-batch').click(); // dos PDFs: «dos documentos distintos»
  await page.waitForURL('**/lote');
  await expect(page.getByRole('heading', { name: '1 · Subir los PDF' })).toBeVisible();
}

/** Goes through the two steps with one template and opens the panel. */
async function openPanel(page: Page) {
  await startSteps(page);
  await page.getByTestId('next-templates').click();
  await page
    .getByTestId('input-templates')
    .setInputFiles(file('factura-0331.json', json, 'application/json'));
  await expect(page.getByTestId('template-rows')).toContainText(`${FIELDS} campos`);
  await page.getByTestId('open-panel').click();
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
}

/** Waits until the batch is really written to IndexedDB (the write is asynchronous). */
async function waitForSavedBatch(page: Page, count: number) {
  await expect
    .poll(() =>
      page.evaluate(
        (name) =>
          new Promise<number>((resolve) => {
            const request = indexedDB.open(name);
            request.onerror = () => resolve(-1);
            request.onsuccess = () => {
              const db = request.result;
              if (!db.objectStoreNames.contains('items')) {
                db.close();
                resolve(0);
                return;
              }
              const query = db.transaction('items').objectStore('items').count();
              query.onsuccess = () => {
                db.close();
                resolve(query.result);
              };
              query.onerror = () => {
                db.close();
                resolve(-1);
              };
            };
          }),
        'pdf-annotator-batch',
      ),
    )
    .toBe(count);
}

/** Opens the first PDF of the panel (the one with a template) in the editor. */
async function openFirst(page: Page, expectB = false) {
  await page.getByTestId('view-list').click();
  await page
    .getByTestId('panel-item')
    .filter({ hasText: 'factura-0331' })
    .getByRole('button', { name: 'Revisar' })
    .click();
  await page.waitForURL('**/workspace?lote=*');
  await expect(page.locator('.canvas--pdf')).toBeVisible();
  if (expectB) {
    await expect(page.locator('.migration-bar')).toContainText('Editando versión B');
  }
}

async function attachVersion2(page: Page) {
  await page
    .getByTestId('input-b')
    .setInputFiles(file('factura-0331-nuevo.pdf', pdf, 'application/pdf'));
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
}

async function openRow(page: Page) {
  await openFirst(page, true);
}

test('one PDF on the landing opens the traditional editor', async ({ page }) => {
  await stubAnalytics(page);
  await page.goto('/landing');
  await page
    .locator('input[type=file]')
    .setInputFiles(file('factura-0331.pdf', pdf, 'application/pdf'));
  await page.waitForURL('**/workspace');
  await expect(page.locator('.migration-bar')).toHaveCount(0);
});

test('the real first page is shown as a thumbnail in the steps and in the panel', async ({
  page,
}) => {
  await startSteps(page);
  await expect(page.locator('[data-testid="draft-pdfs"] app-pdf-thumb img')).toHaveCount(2);
  await page.getByTestId('next-templates').click();
  await page.getByTestId('open-panel').click();
  await expect(page.locator('[data-testid="panel-item"] app-pdf-thumb img')).toHaveCount(2);
});

test('several PDFs go through the steps and end in the panel (grid and list)', async ({ page }) => {
  await openPanel(page);
  await expect(page.getByTestId('panel-grid')).toBeVisible();
  await page.getByTestId('view-list').click();
  await expect(page.getByTestId('panel-list')).toBeVisible();
  await expect(page.locator('.batch-bar__count')).toHaveText('0 de 2 listos');
  await page.getByRole('button', { name: /Sin plantilla/ }).click();
  await expect(page.getByTestId('panel-item')).toHaveCount(1);
});

test('a PDF without a new version is edited with its own template and marked ready', async ({
  page,
}) => {
  await openPanel(page);
  await openFirst(page);
  await expect(page.locator('.migration-bar')).toContainText('Editando con su plantilla');
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
  await expect(page.getByTestId('batch-position')).toHaveText('1 de 2');
  await expect(page.getByTestId('view-menu')).toContainText('Mapeo');

  await page.getByTestId('batch-next').click();
  await expect(page.getByTestId('batch-position')).toHaveText('2 de 2');
  await expect(page.locator('.annotation')).toHaveCount(0);
  await page.getByTestId('batch-prev').click();
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);

  await page.getByTestId('mark-ready').click();
  await page.waitForURL('**/lote');
  await expect(page.locator('.batch-bar__count')).toHaveText('1 de 2 listos');
});

test('a saved batch is offered on the landing', async ({ page }) => {
  await openPanel(page);
  await waitForSavedBatch(page, 2);
  await page.goto('/landing');
  await expect(page.getByTestId('resume-batch')).toBeVisible();
  await page.getByTestId('resume-batch').getByRole('button', { name: 'Continuar el lote' }).click();
  await page.waitForURL('**/lote');
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
});

test('new versions (B) are paired by name and shown in the list', async ({ page }) => {
  await openPanel(page);
  await expect(page.getByTestId('versions-drop')).toBeVisible();
  await page.getByTestId('view-list').click();
  await page
    .getByTestId('input-b')
    .setInputFiles(file('factura-0331-nuevo.pdf', pdf, 'application/pdf'));
  await expect(
    page.getByTestId('panel-item').filter({ hasText: 'factura-0331' }).first(),
  ).toContainText('factura-0331-nuevo.pdf');
});

test('B starts empty, A can be put in and the PDF is marked ready and downloaded', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);

  await expect(page.getByTestId('mark-ready')).toContainText(`faltan ${FIELDS}`);
  await expect(page.locator('.migration-row[data-status="missing"]')).toHaveCount(FIELDS);

  await openLote(page);

  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-copy').click();
  await expect(page.locator('.migration-row[data-status="missing"]')).toHaveCount(0);
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
  await expect(page.getByTestId('mark-ready')).toBeEnabled();

  // A single undo step takes the template back out.
  await page.keyboard.press('Control+z');
  await expect(page.locator('.migration-row[data-status="missing"]')).toHaveCount(FIELDS);
  await page.keyboard.press('Control+y');
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);

  await page.getByTestId('mark-ready').click();
  await expect(page.getByRole('dialog')).toContainText('factura-0331-nuevo.pdf');
  await page.getByTestId('confirm-ready').click();
  await page.waitForURL('**/lote');
  await expect(page.getByTestId('panel-list')).toContainText('Listo');
  await expect(page.locator('.batch-bar__count')).toHaveText('1 de 2 listos');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('download-ready').click(),
  ]);
  expect(download.suggestedFilename()).toBe('factura-0331-nuevo.json');
  const content = JSON.parse(readFileSync((await download.path()) as string, 'utf8'));
  expect(content.pages[0].fields).toHaveLength(FIELDS);

  // P-160 a P-162: the same download can leave the keys unquoted; the stored JSON stays strict.
  await page.getByTestId('json-format-open').first().click();
  await expect(page.getByTestId('json-format-chip')).toHaveClass(/jfm__chip--ok/);
  await page.getByTestId('json-format-keys-bare').click();
  await expect(page.getByTestId('json-format-chip')).not.toHaveClass(/jfm__chip--ok/);
  await expect(page.getByTestId('json-format-preview')).toContainText('mapField: "nombre"');
  await page.getByTestId('json-format-apply').click();
  const [bare] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('download-ready').click(),
  ]);
  const bareText = readFileSync((await bare.path()) as string, 'utf8');
  expect(bareText).toMatch(/^\{\s*pages: \[/);
  await expect(page.locator('.toast')).toContainText('formato no estricto');
});

test('the «Poner plantilla A» menu closes on an outside click and on Escape', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);

  await openLote(page);

  await page.getByTestId('put-template-a').click();
  await expect(page.getByTestId('put-a-copy')).toBeVisible();
  await page
    .locator('.pdf-viewer, .viewer, body')
    .first()
    .click({ position: { x: 5, y: 300 } });
  await expect(page.getByTestId('put-a-copy')).toBeHidden();

  await openLote(page);

  await page.getByTestId('put-template-a').click();
  await expect(page.getByTestId('put-a-copy')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('put-a-copy')).toBeHidden();
});

test('missing fields are counted on «Listo» until each one is placed or dismissed', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);

  await openLote(page);

  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-copy').click();
  // Remove one annotation from B: it reappears as «Falta en B».
  await page
    .locator('.annotation')
    .first()
    .click({ modifiers: ['Shift'] });
  await page.keyboard.press('Delete');
  await expect(page.locator('.migration-row[data-status="missing"]')).toHaveCount(1);
  await expect(page.getByTestId('mark-ready')).toContainText('faltan 1');
  await expect(page.locator('.reference-field--missing')).toHaveCount(1);

  await page.getByTestId('place-missing').click();
  await expect(page.locator('.migration-row[data-status="missing"]')).toHaveCount(0);
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);

  await page
    .locator('.annotation')
    .first()
    .click({ modifiers: ['Shift'] });
  await page.keyboard.press('Delete');
  await page.getByTestId('dismiss-missing').click();
  await expect(page.getByTestId('mark-ready')).toBeEnabled();
  await expect(page.locator('.migration-dismissed')).toContainText('Descartados de A (1)');
});

test('a moved field is reported and A can be seen alone by holding the A key', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-copy').click();

  await page
    .locator('.annotation')
    .first()
    .click({ modifiers: ['Shift'] });
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.migration-row[data-status="moved"]')).toHaveCount(1);
  await expect(page.locator('.reference-field')).toHaveCount(1);

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.down('a');
  await expect(page.locator('.canvas-container--reference-only')).toHaveCount(1);
  await expect(page.locator('.reference-field--solo')).toHaveCount(FIELDS);
  await page.keyboard.up('a');
  await expect(page.locator('.canvas-container--reference-only')).toHaveCount(0);
});

test('moved fields are informative: the chip says reviewed and the summary starts collapsed (P-147)', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-copy').click();

  await page
    .locator('.annotation')
    .first()
    .click({ modifiers: ['Shift'] });
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.migration-row[data-status="moved"]')).toHaveCount(1);
  await expect(page.locator('.migration-panel__head .migration-chip')).toContainText('Revisado');
  await expect(page.getByTestId('migration-reviewed')).toBeVisible();
  await expect(page.getByTestId('migration-list')).toBeHidden();
  await page.getByTestId('migration-summary-toggle').click();
  await expect(page.getByTestId('migration-list')).toBeVisible();
});

test('the batch and B survive a reload of the tray', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-copy').click();
  await page.waitForTimeout(600); // autosave debounce
  await page.getByTestId('back-to-batch').click();
  await page.waitForURL('**/lote');

  await page.reload();
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
  await openRow(page);
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
});

test('an unpaired new version waits in the tray and is assigned by hand or discarded', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await page
    .getByTestId('input-b')
    .setInputFiles([
      file('otro-documento.pdf', pdf, 'application/pdf'),
      file('copia.pdf', pdf, 'application/pdf'),
    ]);
  // En el panel solo una línea con el recuento; la lista vive en la bandeja.
  await expect(page.getByTestId('unpaired-b')).toContainText('Versiones B sin pareja: 2');
  await page.getByTestId('unpaired-open').click();
  const tray = page.getByTestId('unpaired-tray');
  await expect(tray).toBeVisible();
  await tray.getByTestId('tray-tab-none').click();
  await tray.getByTestId('tray-row').first().getByTestId('assign-unpaired').click();
  await expect(page.getByTestId('assign-unpaired-count').first()).toBeVisible();
  await page.getByTestId('assign-unpaired-search').fill('zzz-no-existe');
  await expect(page.getByTestId('assign-unpaired-none')).toBeVisible();
  await page.getByTestId('assign-unpaired-search').fill('');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('panel-list')).toContainText('otro-documento.pdf');
  await expect(page.getByTestId('unpaired-b')).toContainText('Versiones B sin pareja: 1');
  await tray
    .getByTestId('tray-row')
    .first()
    .getByRole('button', { name: /^Descartar/ })
    .click();
  await expect(tray).toHaveCount(0);
  await expect(page.getByTestId('unpaired-b')).toHaveCount(0);
  await expect(page.getByTestId('versions-drop')).toContainText('Versiones B añadidas: 1');
  // A B can still be assigned from its row, whatever its name.
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('row-upload-b').first().click();
  await (await chooser).setFiles(file('cualquier-nombre.pdf', pdf, 'application/pdf'));
  await expect(page.getByTestId('panel-list')).toContainText('cualquier-nombre.pdf');
});

test('there is no third step: the panel opens from step 2 with the B strip always there', async ({
  page,
}) => {
  await startSteps(page);
  await expect(page.locator('.batch-steps li')).toHaveCount(2);
  await page.getByTestId('next-templates').click();
  await expect(page.getByTestId('draft-summary')).toContainText('2');
  await expect(page.getByText('Tengo nuevas versiones (B)')).toHaveCount(0);
  await page.getByTestId('open-panel').click();
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
  await expect(page.getByTestId('versions-drop')).toContainText('Versiones B');
  await expect(page.getByTestId('batch-io')).toContainText('Salida');
});

test('templates pasted from Mongo are matched to the PDFs by pdfName', async ({ page }) => {
  await startSteps(page);
  await page.getByTestId('next-templates').click();
  await page.getByTestId('tab-paste').click();
  const pages = JSON.stringify(JSON.parse(json.toString()).pages);
  const text = `[
    { _id: ObjectId("65f1c0aa"), pdfName: 'factura-0331.pdf', type: 'T_A', fontSize: 10, pages: ${pages} },
    { _id: { $oid: "65f1c0ab" }, pdfName: 'otro.pdf', pages: ${pages} }
  ]`;
  await page.getByTestId('paste-text').fill(text);
  await page.getByTestId('paste-match').click();
  await expect(page.getByTestId('paste-found')).toContainText('2 plantillas');
  await expect(page.getByTestId('template-rows')).toContainText(`${FIELDS} campos`);

  // The leftover template is assigned by hand to the other PDF.
  await page.getByTestId('assign-pasted').click();
  await page.getByTestId('assign-pasted-search').fill('otro');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('template-rows')).toContainText('otro.pdf');

  await page.getByTestId('open-panel').click();
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Sin plantilla/ })).toContainText('0');
});

test('pasted JSON with a syntax error points to the line and does not block', async ({ page }) => {
  await startSteps(page);
  await page.getByTestId('next-templates').click();
  await page.getByTestId('tab-paste').click();
  await page.getByTestId('paste-text').fill('[\n  { "pdfName": "a.pdf" "pages": [] }\n]');
  await page.getByTestId('paste-match').click();
  await expect(page.getByTestId('paste-error')).toContainText('línea 2');
  await expect(page.getByTestId('open-panel')).toBeEnabled();
});

test('in a batch «Documento» has no «empezar de cero» and completes the PDF with layers', async ({
  page,
}) => {
  await openPanel(page);
  await openFirst(page);
  await page.getByTestId('batch-next').click(); // factura-0332: no template, no new version
  await expect(page.locator('.annotation')).toHaveCount(0);

  // «Anotaciones» points to «Documento» while there is no template
  await expect(page.getByTestId('no-template-note')).toBeVisible();
  await page.getByTestId('no-template-note').getByRole('button').click();

  await expect(page.getByTestId('batch-document')).toBeVisible();
  await expect(page.getByText('¿Quieres empezar de cero?')).toHaveCount(0);
  await expect(page.getByTestId('doc-layer-a')).toContainText('Sin plantilla');
  await expect(page.getByTestId('doc-layer-b')).toContainText('Sin versión nueva');

  // Template A pasted from text: loaded into the editor
  await page.getByTestId('doc-a-paste').click();
  await page
    .getByTestId('doc-a-text')
    .fill(
      '{ "pages": [ { "num": 1, "fields": [ { "type": "text", "x": 100, "y": 700, "mapField": "a.b" } ] } ] }',
    );
  await page.getByTestId('doc-a-apply').click();
  await expect(page.getByTestId('doc-layer-a')).toContainText('1 campos');
  await expect(page.locator('.annotation')).toHaveCount(1);

  // Wrong JSON shows an error and keeps the template
  await page.getByTestId('doc-a-paste').click();
  await page.getByTestId('doc-a-text').fill('{ no es json');
  await page.getByTestId('doc-a-apply').click();
  await expect(page.getByTestId('doc-a-error')).toBeVisible();
  await page.getByTestId('doc-a-paste').click();

  // New version B: annotations stay as template A, B starts empty
  await page
    .getByTestId('doc-b-input')
    .setInputFiles(file('factura-0332-nuevo.pdf', pdf, 'application/pdf'));
  await expect(page.locator('.migration-bar')).toContainText('Editando versión B');
  await expect(page.getByTestId('doc-layer-b')).toContainText('factura-0332-nuevo.pdf');
  await expect(page.locator('.annotation')).toHaveCount(0);

  // Removing B asks first and goes back to the original with its template
  await page.getByTestId('doc-b-remove').click();
  await expect(page.getByTestId('doc-b-remove-confirm')).toBeVisible();
  await page.getByTestId('doc-b-remove-yes').click();
  await expect(page.locator('.migration-bar')).toContainText('Editando con su plantilla');
  await expect(page.locator('.annotation')).toHaveCount(1);

  // Replacing the PDF asks first and keeps the annotations
  await page
    .getByTestId('doc-replace-input')
    .setInputFiles(file('otro.pdf', pdf, 'application/pdf'));
  await expect(page.getByTestId('doc-replace-confirm')).toBeVisible();
  await page.getByTestId('doc-replace-yes').click();
  await expect(page.getByTestId('batch-document')).toContainText('otro.pdf');
  await expect(page.locator('.annotation')).toHaveCount(1);
});

test('without template A the modes still compare the PDFs; JSON without fields is refused', async ({
  page,
}) => {
  await openPanel(page);
  await openFirst(page);
  await page.getByTestId('batch-next').click();
  await expect(page.getByTestId('batch-position')).toHaveText('2 de 2');
  await expect(page.locator('.annotation')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Archivos' }).click();
  await page.getByTestId('doc-b-input').setInputFiles(file('x-nuevo.pdf', pdf, 'application/pdf'));
  await expect(page.locator('.migration-bar')).toContainText('Editando versión B');
  await expect(page.getByTestId('no-template-a')).toBeVisible();
  await expect(page.getByTestId('mode-split')).toBeEnabled();
  await expect(page.getByTestId('put-template-a')).toBeDisabled();
  // A has no fields, but its PDF is still shown on the left of «Dividida».
  await openLote(page);
  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();
  await expect(page.getByTestId('split-a').locator('.reference-field')).toHaveCount(0);
  await expect(page.getByTestId('split-a').locator('canvas')).toHaveJSProperty(
    'width',
    await page.locator('.canvas--pdf').evaluate((el: HTMLCanvasElement) => el.width),
  );
  await openLote(page);
  await page.getByTestId('mode-overlay').click();
  // «Alternar» switches the page between the PDF of B and the PDF of A.
  await openLote(page);
  await page.getByTestId('mode-toggle').click();
  await expect(page.locator('.reference-pdf')).toHaveCount(0);
  await openLote(page);
  await page.getByTestId('toggle-a').click();
  await expect(page.locator('.reference-pdf')).toHaveCount(1);
  await openLote(page);
  await page.getByTestId('toggle-b').click();
  await expect(page.locator('.reference-pdf')).toHaveCount(0);
  await openLote(page);
  await page.getByTestId('mode-overlay').click();
  // Holding «A» swaps the page for A's PDF.
  await page.keyboard.down('a');
  await expect(page.locator('.reference-pdf')).toHaveCount(1);
  await page.keyboard.up('a');
  await expect(page.locator('.reference-pdf')).toHaveCount(0);

  await page.getByTestId('doc-a-paste').click();
  await page.getByTestId('doc-a-text').fill('{ "pages": [ { "num": 1, "fields": [] } ] }');
  await page.getByTestId('doc-a-apply').click();
  await expect(page.getByTestId('doc-a-error')).toBeVisible();
  await expect(page.getByTestId('doc-layer-a')).toContainText('Sin plantilla');
});

test('«Dividida»: the A/B tags do not overlap the «Mostrar origen» legend', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await page.evaluate(() => localStorage.setItem('pdf-annotator.showOrigin', '1'));
  await page.reload();
  await openLote(page);
  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();
  const legend = await page.locator('.origin-legend').boundingBox();
  for (const tag of [
    page.locator('.split-tag:not(.split-tag--b)'),
    page.locator('.split-tag--b'),
  ]) {
    const box = await tag.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(legend!.y + legend!.height);
  }
});

test('«Dividida» shows A with its fields on the left and B on the right', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);

  await openLote(page);

  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();
  await expect(page.locator('.canvas--pdf')).toBeVisible();
  await expect(page.getByTestId('split-a').locator('.reference-field')).toHaveCount(FIELDS);
  await expect(page.getByTestId('split-a').locator('canvas')).toHaveJSProperty(
    'width',
    await page.locator('.canvas--pdf').evaluate((el: HTMLCanvasElement) => el.width),
  );

  // B is edited on the right: put A in and B gets the fields
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-copy').click();
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
  await expect(page.getByTestId('split-a').locator('.reference-field')).toHaveCount(FIELDS);

  // The pointer on a field of B lights its pair in A (and the other way round)
  await page.locator('.annotation').first().hover();
  await expect(page.getByTestId('split-a').locator('.reference-field--pair')).toHaveCount(1);
  const box = await page.getByTestId('split-a').locator('.reference-field').nth(2).boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page.locator('.annotation--pair')).toHaveCount(1);

  await openLote(page);

  await page.getByTestId('mode-overlay').click();
  await expect(page.getByTestId('split-a')).toHaveCount(0);
});

test('A and B with a different number of pages say so in the bar', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  const twoPages = await PDFDocument.create();
  twoPages.addPage([595, 842]);
  twoPages.addPage([595, 842]);
  await page
    .getByTestId('input-b')
    .setInputFiles(
      file('factura-0331-nuevo.pdf', Buffer.from(await twoPages.save()), 'application/pdf'),
    );
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
  await openRow(page);
  await expect(page.getByTestId('pages-differ')).toContainText('A 1 págs · B 2 págs');
});

test('a new batch starts from zero: the saved one is not added to it', async ({ page }) => {
  await openPanel(page);
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
  await waitForSavedBatch(page, 2);
  await page.goto('/landing');
  await expect(page.getByTestId('resume-batch')).toBeVisible();
  // Without choosing «Continuar», two new PDFs start a new batch.
  await page
    .locator('input[type=file]')
    .setInputFiles([
      file('nuevo-a.pdf', pdf, 'application/pdf'),
      file('nuevo-b.pdf', pdf, 'application/pdf'),
    ]);
  await page.getByTestId('pair-ask-batch').click(); // dos PDFs: «dos documentos distintos»
  await page.waitForURL('**/lote');
  await page.getByTestId('next-templates').click();
  await page.getByTestId('open-panel').click();
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
  await expect(page.getByTestId('panel-grid')).not.toContainText('factura-0331');
  await page.reload();
  await expect(page.getByTestId('panel-item')).toHaveCount(2);
});

/** The example invoice drawn 20 pt to the right and 30 pt lower: its texts keep their words but move. */
async function shiftedPdf(dx: number, dy: number): Promise<Buffer> {
  const source = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const [embedded] = await out.embedPdf(source, [0]);
  const { width, height } = embedded;
  const sheet = out.addPage([width, height]);
  sheet.drawPage(embedded, { x: dx, y: dy });
  return Buffer.from(await out.save());
}

test('«Copiar y ajustar por textos» proposes the shift, is reviewed and applied in one undo step', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await page
    .getByTestId('input-b')
    .setInputFiles(file('factura-0331-nuevo.pdf', await shiftedPdf(20, -30), 'application/pdf'));
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
  await openRow(page);

  await openLote(page);

  await page.getByTestId('put-template-a').click();
  await expect(page.getByTestId('put-a-adjust')).toBeEnabled();
  await page.getByTestId('put-a-adjust').click();

  const review = page.getByTestId('adjust-review');
  await expect(page.getByTestId('adjust-apply')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('split-a')).toBeVisible();
  // B is not touched until the proposal is applied
  await expect(page.locator('.annotation')).toHaveCount(0);
  await page.getByTestId('adjust-toggle-list').click();
  await expect(page.getByTestId('adjust-fields')).toContainText('→ 20 pt');
  await expect(page.getByTestId('adjust-fields')).toContainText('↓ 30 pt');

  // Cancel leaves B as it was
  await page.getByTestId('adjust-cancel').click();
  await expect(page.getByTestId('adjust-review')).toHaveCount(0);
  await expect(page.locator('.annotation')).toHaveCount(0);

  await openLote(page);

  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-adjust').click();
  await expect(page.getByTestId('adjust-apply')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('adjust-toggle-list').click();
  await page.getByTestId('adjust-tab-texts').click();
  await expect(page.getByTestId('adjust-anchors').locator('li').first()).toBeVisible();
  await page.getByTestId('adjust-apply').click();
  await expect(page.getByTestId('adjust-review')).toHaveCount(0);
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);

  // One undo step takes everything back out
  await page.keyboard.press('Control+z');
  await expect(page.locator('.annotation')).toHaveCount(0);
});

test('A and B of different size: the notice lets you fit the coordinates of A to B or not', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  const landscape = await PDFDocument.create();
  landscape.addPage([842, 595]);
  await page
    .getByTestId('input-b')
    .setInputFiles(
      file('factura-0331-nuevo.pdf', Buffer.from(await landscape.save()), 'application/pdf'),
    );
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
  await openRow(page);

  // Asks first, in any mode
  await expect(page.getByTestId('fit-ask')).toContainText('595 × 842');
  await expect(page.getByTestId('fit-ask')).toContainText('842 × 595');

  // Leave them: A is shown as it is, and it can be fitted later
  await page.getByTestId('fit-no').click();
  await expect(page.getByTestId('fit-off')).toBeVisible();
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await expect(page.getByTestId('put-a-fit').locator('input')).not.toBeChecked();
  await page.getByTestId('put-a-copy').click();
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
  const plain = await page
    .locator('.annotation')
    .first()
    .evaluate((el: HTMLElement) => el.style.left);

  // Fit: the copy lands scaled in one history step, and the choice is remembered
  await page.getByTestId('fit-apply').click();
  await expect(page.getByTestId('fit-on')).toContainText('×1.42');
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await expect(page.getByTestId('put-a-fit').locator('input')).toBeChecked();
  await page.getByTestId('put-a-copy').click();
  await page.getByTestId('put-a-confirm').click();
  await expect(page.locator('.toast')).toContainText('ajustados al tamaño de B');
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
  const fitted = await page
    .locator('.annotation')
    .first()
    .evaluate((el: HTMLElement) => el.style.left);
  expect(parseFloat(fitted)).toBeGreaterThan(parseFloat(plain) * 1.2);

  // Closing the notice keeps the fit; the bell can still remove it
  await page.getByTestId('notice-close-fit').click();
  await expect(page.getByTestId('fit-on')).toHaveCount(0);
  await page.getByTestId('notices-bell').click();
  await page.getByTestId('notice-fit-toggle').click();
  await page.getByTestId('notice-reopen-fit').click();
  await expect(page.getByTestId('fit-off')).toBeVisible();
});

test('the bar and the notices stay inside the header at 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPanel(page);
  await page.getByTestId('view-list').click();
  const twoPages = await PDFDocument.create();
  twoPages.addPage([595, 842]);
  twoPages.addPage([595, 842]);
  await page
    .getByTestId('input-b')
    .setInputFiles(
      file('factura-0331-nuevo.pdf', Buffer.from(await twoPages.save()), 'application/pdf'),
    );
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
  await openRow(page);
  await expect(page.getByTestId('pages-differ')).toBeVisible();
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
  const header = await box('header.header');
  for (const target of [
    '[data-testid=batch-position]',
    '[data-testid=pages-differ]',
    '[data-testid=mark-ready]',
  ]) {
    const b = await box(target);
    expect(b.x + b.width, target).toBeLessThanOrEqual(header.x + header.width);
  }
});

test('informative notices can be closed and found again in the bell', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  const twoPages = await PDFDocument.create();
  twoPages.addPage([595, 842]);
  twoPages.addPage([595, 842]);
  await page
    .getByTestId('input-b')
    .setInputFiles(
      file('factura-0331-nuevo.pdf', Buffer.from(await twoPages.save()), 'application/pdf'),
    );
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
  await openRow(page);

  await expect(page.getByTestId('pages-differ')).toBeVisible();
  await expect(page.getByTestId('notices-count')).toHaveCount(0);
  await page.getByTestId('notice-close-pagesDiffer').click();
  await expect(page.getByTestId('pages-differ')).toHaveCount(0);
  await expect(page.getByTestId('notices-bell')).toBeFocused();
  await expect(page.getByTestId('notices-count')).toHaveText('1');

  // The bell lists it, Esc closes the panel and gives the focus back
  await page.getByTestId('notices-bell').click();
  await expect(page.getByTestId('notice-row-pagesDiffer')).toContainText('B 2 páginas');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('notices-panel')).toHaveCount(0);
  await expect(page.getByTestId('notices-bell')).toBeFocused();

  // «Mostrar de nuevo» puts it back
  await page.getByTestId('notices-bell').click();
  await page.getByTestId('notice-reopen-pagesDiffer').click();
  await expect(page.getByTestId('pages-differ')).toBeVisible();
  await expect(page.getByTestId('notices-count')).toHaveCount(0);

  // With no closed notice the bell is not shown (P-143)
  await expect(page.getByTestId('notices-bell')).toHaveCount(0);
});

async function openAdjust(page: Page) {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await page
    .getByTestId('input-b')
    .setInputFiles(file('factura-0331-nuevo.pdf', await shiftedPdf(20, -30), 'application/pdf'));
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331-nuevo.pdf');
  await openRow(page);
  await openLote(page);
  await page.getByTestId('put-template-a').click();
  await page.getByTestId('put-a-adjust').click();
  await expect(page.getByTestId('adjust-apply')).toBeVisible({ timeout: 20000 });
}

test('the adjustment is a notice under the bar: ✕ sends it to the bell and it never covers B', async ({
  page,
}) => {
  await openAdjust(page);
  const review = page.getByTestId('adjust-review');
  const strip = await review.boundingBox();
  const canvas = await page.locator('.canvas--pdf').boundingBox();
  expect(strip!.y + strip!.height).toBeLessThanOrEqual(canvas!.y + 1);

  // the list opens in the flow and pushes the viewer down
  await page.getByTestId('adjust-toggle-list').click();
  await expect(page.getByTestId('adjust-drawer')).toBeVisible();
  const drawer = await page.getByTestId('adjust-drawer').boundingBox();
  const canvasOpen = await page.locator('.canvas--pdf').boundingBox();
  expect(drawer!.y + drawer!.height).toBeLessThanOrEqual(canvasOpen!.y + 1);

  // ✕ closes the notice but keeps the proposal drawn and applicable
  await page.getByTestId('notice-close-adjust').click();
  await expect(page.getByTestId('adjust-review')).toHaveCount(0);
  await expect(page.getByTestId('notices-count')).toHaveText('1');
  await expect(page.locator('.reference-field--proposal').first()).toBeVisible();
  await expect(page.locator('.annotation')).toHaveCount(0);

  await page.getByTestId('notices-bell').click();
  await expect(page.getByTestId('notice-row-adjust')).toBeVisible();
  await page.getByTestId('notice-reopen-adjust').click();
  await expect(page.getByTestId('adjust-review')).toBeVisible();

  // Esc closes the notice (it does not cancel), and the bell applies it
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('adjust-review')).toHaveCount(0);
  await page.getByTestId('notices-bell').click();
  await page.getByTestId('notice-adjust-apply').click();
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
});

test('the proposal can be read at a glance: highlight, arrow, original view and field card', async ({
  page,
}) => {
  await openAdjust(page);
  await page.getByTestId('adjust-toggle-list').click();

  // pointer on a row: highlighted on B (with arrow and distance) and on A
  await page.getByTestId('adjust-fields').locator('li').first().hover();
  await expect(page.locator('.reference-field--hover').first()).toBeVisible();
  await expect(page.locator('.adjust-delta')).toContainText('→ 20 pt');
  await expect(page.getByTestId('split-a').locator('.reference-field--hover')).toHaveCount(1);
  await page.mouse.move(2, 2);

  // «Original» (or holding P) puts every field back where it is in A
  await expect(page.locator('.reference-field--proposal').first()).toBeVisible();
  await page.getByTestId('adjust-view-original').click();
  await expect(page.locator('.reference-field--proposal')).toHaveCount(0);
  await expect(page.locator('.reference-field--grey').first()).toBeVisible();
  await page.getByTestId('adjust-view-proposal').click();
  await expect(page.locator('.reference-field--proposal').first()).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.down('p');
  await expect(page.locator('.reference-field--proposal')).toHaveCount(0);
  await page.keyboard.up('p');
  await expect(page.locator('.reference-field--proposal').first()).toBeVisible();

  // anchors pinned on both pages
  await page.getByTestId('adjust-show-anchors').check();
  await expect(page.locator('.adjust-pin').first()).toBeVisible();
  await expect(page.getByTestId('split-a').locator('.adjust-pin').first()).toBeVisible();

  // a click on a proposed field opens its card; a shift typed by hand marks it «Manual»
  const box = await page.locator('.reference-field--proposal').first().boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const card = page.getByTestId('adjust-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('→ 20 pt');
  await card.locator('input[type=number]').first().fill('30');
  await card.getByTestId('adjust-card-manual').click();
  await expect(page.locator('.reference-field--manual').first()).toBeVisible();
  await page.getByTestId('adjust-card-close').click();
  await expect(card).toHaveCount(0);

  await page.getByTestId('adjust-apply').click();
  await expect(page.locator('.annotation')).toHaveCount(FIELDS);
});

test('«Dividida»: the chip unlinks the zoom of A and B and links them again', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();

  const chip = page.getByTestId('split-link');
  await expect(chip).toContainText('Enlazado');
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  const widthB = () => page.locator('.canvas--pdf').evaluate((el: HTMLCanvasElement) => el.width);
  const widthA = () =>
    page
      .getByTestId('split-a')
      .locator('canvas')
      .evaluate((el: HTMLCanvasElement) => el.width);
  expect(await widthA()).toBe(await widthB());

  await chip.click();
  await expect(chip).toContainText('Desenlazado');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('footer-unlinked')).toBeVisible();

  const b0 = await widthB();
  // Under CI load the first wheel can land before the unlinked pane is ready: retry the gesture
  // (re-measuring the pane) until A grows.
  await expect(async () => {
    const box = await page.getByTestId('split-a').boundingBox();
    if (!box) throw new Error('no A pane');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await expect.poll(widthA, { timeout: 2000 }).toBeGreaterThan(b0);
  }).toPass({ timeout: 15000 });
  expect(await widthB()).toBe(b0);

  // «L» links them again and A takes the zoom of B.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('l');
  await expect(chip).toContainText('Enlazado');
  await expect.poll(widthA).toBe(await widthB());

  // «Deshacer» in the notice gives A its own zoom back.
  await page.getByTestId('toast-action').click();
  await expect(chip).toContainText('Desenlazado');
  await expect.poll(widthA).toBeGreaterThan(await widthB());
});

test('«Dividida»: the double click of the viewer acts on the pane under the pointer (P-106)', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();

  const widthB = () => page.locator('.canvas--pdf').evaluate((el: HTMLCanvasElement) => el.width);
  const widthA = () =>
    page
      .getByTestId('split-a')
      .locator('canvas')
      .evaluate((el: HTMLCanvasElement) => el.width);
  const middleDouble = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    for (let i = 0; i < 2; i += 1) {
      await page.mouse.down({ button: 'middle' });
      await page.mouse.up({ button: 'middle' });
    }
  };

  // Unlinked: only the pane under the pointer changes.
  await page.getByTestId('split-link').click();
  await expect(page.getByTestId('footer-unlinked')).toBeVisible();
  const bBefore = await widthB();
  const a0 = await widthA();
  const paneA = (await page.getByTestId('split-a').boundingBox())!;
  // Start from a zoom of A that is neither 100 % nor the fit, whatever the viewport size.
  await page.mouse.move(paneA.x + 60, paneA.y + 60);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(widthA).toBeGreaterThan(a0);
  const aBefore = await widthA();
  await middleDouble(paneA.x + 60, paneA.y + 60);
  await expect.poll(widthA).not.toBe(aBefore);
  expect(await widthB()).toBe(bBefore);

  // Linked: a double click over B changes both panes together.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('l');
  await expect(page.getByTestId('split-link')).toContainText('Enlazado');
  // Linking re-renders B at A's zoom: take the starting width only once both panes stopped changing.
  let b0 = await widthB();
  let steady = 0;
  await expect
    .poll(
      async () => {
        const [a, b] = [await widthA(), await widthB()];
        steady = a === b && b === b0 ? steady + 1 : 0;
        b0 = b;
        return steady >= 3;
      },
      { intervals: [200] },
    )
    .toBe(true);
  const canvasB = (await page.locator('.canvas--pdf').boundingBox())!;
  await middleDouble(canvasB.x + canvasB.width / 2, canvasB.y + 40);
  await expect.poll(widthB).not.toBe(b0);
  await expect.poll(widthA).toBe(await widthB());
});

test('«Dividida»: double click on the A or B tag centers that PDF and again resets the view (P-109)', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();

  const offset = (selector: string) =>
    page.evaluate((sel) => {
      const viewer = document.querySelector('.viewer') as HTMLElement;
      const el = document.querySelector(sel) as HTMLElement;
      const v = viewer.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return Math.round(r.left + r.width / 2 - (v.left + v.width / 2));
    }, selector);
  const scrollLeft = () => page.locator('.viewer').evaluate((el) => Math.round(el.scrollLeft));

  // The resting scroll is only known once the layout has settled: wait until it stops changing.
  let home = await scrollLeft();
  let steady = 0;
  await expect
    .poll(
      async () => {
        const now = await scrollLeft();
        steady = now === home ? steady + 1 : 0;
        home = now;
        return steady >= 3;
      },
      { intervals: [200] },
    )
    .toBe(true);
  expect(await page.locator('.viewer').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );

  // B is on the right; its centre is far from the centre of the viewer until it is centred.
  expect(await offset('.canvas-container--split-b')).toBeGreaterThan(20);
  await page.getByTestId('split-tag-b').dblclick();
  await expect.poll(() => offset('.canvas-container--split-b')).toBeLessThanOrEqual(4);
  expect(await offset('.canvas-container--split-b')).toBeGreaterThanOrEqual(-4);

  // A second double click on the same tag resets the view.
  await page.getByTestId('split-tag-b').dblclick();
  await expect.poll(scrollLeft).toBe(home);

  await page.getByTestId('split-tag-a').dblclick();
  await expect
    .poll(async () => Math.abs(await offset('.canvas-container--split-a')))
    .toBeLessThanOrEqual(4);
});

/** «Dividida» desenlazada: helpers for the A pane, which scrolls on its own (C1). */
async function openUnlinkedSplit(page: Page) {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await attachVersion2(page);
  await openRow(page);
  await openLote(page);
  await page.getByTestId('mode-split').click();
  await expect(page.getByTestId('split-a')).toBeVisible();
  await page.getByTestId('split-link').click();
  await expect(page.getByTestId('split-link')).toContainText('Desenlazado');
}

/** Distance between the centre of A's page and the centre of its pane (0 = centred). */
const offsetInPaneA = (page: Page) =>
  page.getByTestId('split-a').evaluate((pane) => {
    const p = pane.getBoundingClientRect();
    const c = pane.querySelector('canvas')!.getBoundingClientRect();
    return Math.round(c.left + c.width / 2 - (p.left + p.width / 2));
  });

test('«Dividida» desenlazada: A has its own work margin and rests centred in its pane (C1)', async ({
  page,
}) => {
  await openUnlinkedSplit(page);
  const pane = page.getByTestId('split-a');

  // A can be moved sideways: there is empty room on both sides of its page.
  await expect
    .poll(() => pane.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeGreaterThan(200);
  await expect.poll(async () => Math.abs(await offsetInPaneA(page))).toBeLessThanOrEqual(4);

  await pane.evaluate((el) => (el.scrollLeft = 0));
  await expect.poll(() => offsetInPaneA(page)).toBeGreaterThan(100);

  // The A tag stays on screen inside the pane although A has moved.
  const tag = await page.getByTestId('split-tag-a').boundingBox();
  const box = await pane.boundingBox();
  expect(tag!.x).toBeGreaterThanOrEqual(box!.x);
  expect(tag!.x + tag!.width).toBeLessThanOrEqual(box!.x + box!.width);
  expect(tag!.y).toBeGreaterThanOrEqual(box!.y);
});

test('«Dividida» desenlazada: double click on the A tag centres A in its pane (C1)', async ({
  page,
}) => {
  await openUnlinkedSplit(page);
  const pane = page.getByTestId('split-a');
  const widthA = () => pane.locator('canvas').evaluate((el: HTMLCanvasElement) => el.width);
  const w0 = await widthA();

  // Zoom A so it is wider than its pane (retry the gesture under load, as in the zoom test above).
  await expect(async () => {
    const b = await pane.boundingBox();
    if (!b) throw new Error('no A pane');
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await expect.poll(widthA, { timeout: 2000 }).toBeGreaterThan(w0 * 1.15);
  }).toPass({ timeout: 15000 });

  await pane.evaluate((el) => (el.scrollLeft = 0));
  await expect.poll(async () => Math.abs(await offsetInPaneA(page))).toBeGreaterThan(40);
  await page.getByTestId('split-tag-a').dblclick();
  await expect.poll(async () => Math.abs(await offsetInPaneA(page))).toBeLessThanOrEqual(4);

  // A second double click with A already centred goes back to the resting position.
  await page.getByTestId('split-tag-a').dblclick();
  await expect.poll(async () => Math.abs(await offsetInPaneA(page))).toBeGreaterThan(20);
});

test('the panel filters survive going into a PDF and coming back', async ({ page }) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await page.locator('.batch-search').fill('0331');
  await expect(page.getByTestId('panel-item')).toHaveCount(1);
  await page.getByTestId('panel-item').getByRole('button', { name: 'Revisar' }).click();
  await page.waitForURL('**/workspace?lote=*');
  await expect(page.locator('.canvas--pdf')).toBeVisible();
  await page.goBack();
  await page.waitForURL('**/lote');
  await expect(page.locator('.batch-search')).toHaveValue('0331');
  await expect(page.getByTestId('panel-item')).toHaveCount(1);
});

test('the tray suggests pairs by name and accepts them in one click, with undo', async ({
  page,
}) => {
  await openPanel(page);
  await page.getByTestId('view-list').click();
  await page.getByTestId('input-b').setInputFiles([
    // no casan exactamente por nombre, pero se parecen a sus A
    file('factura-0331 firmada.pdf', pdf, 'application/pdf'),
    file('scan_0031.pdf', pdf, 'application/pdf'),
  ]);
  await page.getByTestId('unpaired-open').click();
  const tray = page.getByTestId('unpaired-tray');
  await expect(tray.getByTestId('tray-tab-suggested')).toContainText('1');
  await expect(tray.getByTestId('tray-tab-none')).toContainText('1');
  await expect(tray.getByTestId('tray-row')).toHaveCount(1);
  await expect(tray.getByTestId('tray-row')).toContainText('factura-0331.pdf');
  await tray.getByTestId('tray-accept').click();
  await expect(page.getByTestId('panel-list')).toContainText('factura-0331 firmada.pdf');
  await expect(page.getByTestId('unpaired-b')).toContainText('Versiones B sin pareja: 1');
  // «Deshacer» devuelve la B a la bandeja
  await page.getByTestId('bulk-undo-btn').click();
  await expect(page.getByTestId('panel-list')).not.toContainText('factura-0331 firmada.pdf');
  await expect(page.getByTestId('unpaired-b')).toContainText('Versiones B sin pareja: 2');
});

test('dropping a JSON in «Entrada» opens «Actualizar plantillas» with it loaded', async ({
  page,
}) => {
  await openPanel(page);
  const data = await page.evaluateHandle(
    ({ text }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'factura-0331.json', { type: 'application/json' }));
      return dt;
    },
    { text: json.toString('utf8') },
  );
  await page.getByTestId('versions-drop').dispatchEvent('drop', { dataTransfer: data });
  await expect(page.getByRole('dialog')).toContainText('Actualizar plantillas');
});
