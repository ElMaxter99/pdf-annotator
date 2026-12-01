import { expect, test } from '@playwright/test';
import { addAnnotation, EXAMPLE_JSON, jsonEditor, openSidebarTab, openWorkspace } from './helpers';

test.beforeEach(async ({ page }) => openWorkspace(page, { tab: 'Documento' }));

const tabLabels: Record<string, string> = { Documento: 'Archivos', Ajustes: 'Herramientas' };
const tab = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('tab', { name: new RegExp(`^\\s*${tabLabels[name] ?? name}`) });

test('the sidebar is organised in tabs and shows one section at a time', async ({ page }) => {
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(tab(page, 'Documento')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.sidebar-upload')).toBeVisible();
  await expect(page.locator('.sidebar-thumbnails')).toBeVisible();
  await expect(jsonEditor(page)).toBeHidden();
  await expect(page.locator('.templates')).toBeHidden();

  await openSidebarTab(page, 'Anotaciones');
  await expect(jsonEditor(page)).toBeVisible();
  await expect(page.locator('.sidebar-upload')).toBeHidden();

  await openSidebarTab(page, 'Plantillas');
  await expect(page.locator('.templates')).toBeVisible();

  await openSidebarTab(page, 'Avanzado');
  await expect(page.locator('.advanced-panel')).toBeVisible();
});

test('the cursor coordinates show in the floating bar over the PDF in every tab', async ({ page }) => {
  for (const name of ['Documento', 'Anotaciones', 'Plantillas', 'Avanzado'] as const) {
    await openSidebarTab(page, name);
    const box = await page.locator('.hitbox').boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.locator('.footer .json-coords__value').first()).toBeVisible();
  }
});

test('the Anotaciones tab shows how many annotations there are', async ({ page }) => {
  await expect(tab(page, 'Anotaciones').locator('.sidebar-tab__badge')).toHaveCount(0);
  await addAnnotation(page, 0.3, 0.3, 'uno');
  await expect(tab(page, 'Anotaciones').locator('.sidebar-tab__badge')).toHaveText('1');

  await page.locator('input[type=file][accept="application/json"]').setInputFiles(EXAMPLE_JSON);
  await expect(tab(page, 'Anotaciones').locator('.sidebar-tab__badge')).toHaveText('10');
});

test('tabs can be changed with the arrow keys, Home and End', async ({ page }) => {
  await tab(page, 'Documento').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'Anotaciones')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Anotaciones')).toBeFocused();
  await page.keyboard.press('End');
  await expect(tab(page, 'Ajustes')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'Documento')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'Ajustes')).toHaveAttribute('aria-selected', 'true');
});

test('the tab choice is kept when the sidebar is minimized and expanded again', async ({ page }) => {
  await openSidebarTab(page, 'Ajustes');
  await page.locator('.sidebar-minimize-toggle').click();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.locator('.sidebar-minimize-toggle').click();
  await expect(tab(page, 'Ajustes')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.templates')).toBeVisible();
});

test('the icon rail stays when minimized and opens the chosen panel', async ({ page }) => {
  await page.locator('.sidebar-minimize-toggle').click();
  await expect(page.getByTestId('sidebar-rail')).toBeVisible();
  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('sidebar-rail')).toHaveCount(0);
  await expect(tab(page, 'Ajustes')).toHaveAttribute('aria-selected', 'true');
});

test.describe('narrow screens', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the tabs fit on a phone without horizontal page scroll and stay usable', async ({ page }) => {
    const metrics = await page.evaluate(() => {
      const tabs = document.querySelector('.sidebar-tabs') as HTMLElement;
      return {
        tabsOverflow: tabs.scrollWidth - tabs.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(metrics.tabsOverflow).toBeLessThanOrEqual(0);
    expect(metrics.pageOverflow).toBeLessThanOrEqual(0);

    await openSidebarTab(page, 'Avanzado');
    await expect(page.locator('.advanced-panel')).toBeVisible();
  });
});

test('the sidebar keeps its tabs and the collapse button while the panel scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 700 });
  await openWorkspace(page, { tab: 'Ajustes' });
  const toggle = page.locator('.sidebar-minimize-toggle');
  await expect(toggle).toBeVisible();
  await page.locator('.sidebar-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(toggle).toBeInViewport();
  await expect(page.getByRole('tab', { name: /^\s*Herramientas/ })).toBeInViewport();
  const scrollers = await page.evaluate(
    () =>
      [...document.querySelectorAll('.sidebar')].filter((e) => e.scrollHeight > e.clientHeight + 2).length,
  );
  expect(scrollers).toBe(0);
});
