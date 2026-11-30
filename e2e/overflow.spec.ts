import { expect, test } from '@playwright/test';
import { addAnnotation, openWorkspace, readJson } from './helpers';

test.beforeEach(async ({ page }) => openWorkspace(page));

test('el anclaje puede llegar al borde derecho aunque el texto sobresalga (P-216)', async ({
  page,
}) => {
  await addAnnotation(page, 0.3, 0.3, 'inversisExtraData[12].recommended con un texto larguísimo');
  const ann = page.locator('.annotation').first();
  const canvas = await page.locator('.hitbox').boundingBox();
  const box = await ann.boundingBox();
  if (!canvas || !box) throw new Error('no se encontró la anotación');

  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width - 20, box.y + box.height / 2 + 5, { steps: 6 });
  await expect(page.locator('.annotation-overflow-cue')).toBeVisible();
  await page.mouse.move(canvas.x + canvas.width + 200, box.y + box.height / 2 + 5, { steps: 4 });
  await page.mouse.up();

  const after = await page.locator('.annotation').first().boundingBox();
  if (!after) throw new Error('no se encontró la anotación');
  expect(after.x + after.width).toBeGreaterThan(canvas.x + canvas.width);
  expect(after.x).toBeLessThanOrEqual(canvas.x + canvas.width + 1);
  await expect
    .poll(async () => ((await readJson(page)).pages[0].fields[0] as { x: number }).x)
    .toBeGreaterThan(500);
  await expect(page.locator('.annotation').first()).toHaveAttribute('data-overflow', 'true');
});
