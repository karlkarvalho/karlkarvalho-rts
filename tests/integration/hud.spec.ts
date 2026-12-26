// The buttons round the map, on a phone held sideways.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?seed=1&manual=1&scene=match`);
  await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 20_000 }).toBe('match');
  await step(page, 1);
  return errors;
}
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
const wood = (page: Page): Promise<number> => page.evaluate(() => Math.round((window.game!.state as PlayerView).me.res.wood));
const count = (page: Page, kind: string): Promise<number> => page.evaluate(k => { const v = window.game!.state as PlayerView; return v.buildings.filter(b => b.owner === v.me.id && b.kind === k).length; }, kind);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

test('the main buttons and figures are on the screen', async ({ page }) => {
  const errors = await open(page);
  for (const n of ['Construir', 'Aldeões', 'Treinar', 'Atacar', 'Todos', /Avançar para a era/]) await expect(button(page, n)).toBeVisible();
  await expect(page.locator('.res-wood')).toHaveText('200');
  await expect(page.locator('.pop')).toHaveText('5/10');
  await expect(page.locator('.clock')).toHaveText('12:00');
  if (process.env.EVIDENCE) { await step(page, 80); await page.screenshot({ path: 'production/qa/evidence/etapa1-hud.png' }); }
  expect(errors).toEqual([]);
});

test('a house is chosen, dragged into place and paid for once', async ({ page }) => {
  await open(page);
  await button(page, 'Construir').click();
  await button(page, /^Casa/).click();
  const ok = button(page, 'Construir aqui');
  await expect(ok).toBeEnabled();
  // Onto the Town Centre, in the middle of the screen: refused.
  await page.mouse.click(422, 195); await step(page, 1);
  await expect(ok).toBeDisabled();
  await page.mouse.move(422, 195); await page.mouse.down(); await page.mouse.move(440, 250, { steps: 5 }); await page.mouse.move(450, 300, { steps: 5 }); await page.mouse.up(); await step(page, 1);
  await expect(ok).toBeEnabled();
  await ok.click(); await step(page, 1);
  expect(await wood(page)).toBe(150);
  expect(await count(page, 'house')).toBe(1);
  await expect(button(page, 'Construir')).toBeVisible();
});

test('a farm needs a single tap', async ({ page }) => {
  await open(page);
  await button(page, 'Construir').click();
  await button(page, /^Quinta/).click(); await step(page, 1);
  expect(await count(page, 'farm')).toBe(1);
  expect(await wood(page)).toBe(140);
});

test('what cannot be had is dimmed and says what is missing', async ({ page }) => {
  await open(page);
  await button(page, 'Construir').click();
  for (let i = 0; i < 3; i++) await button(page, /^Quinta/).click();
  await step(page, 1); await page.waitForTimeout(300); await step(page, 1);
  const house = button(page, /^Casa/);
  await expect(house).toHaveAttribute('aria-disabled', 'true');
  await expect(house).toContainText('Faltam 30 de madeira');
  await expect(button(page, /^Castelo/)).toContainText('Era dos Castelos');
});

test('villagers can be told what to favour', async ({ page }) => {
  await open(page);
  await button(page, 'Aldeões').click();
  await button(page, 'Ouro').click();
  expect(await page.evaluate(() => (window.game!.state as PlayerView).me.priority)).toBe('gold');
  await button(page, /^Aldeão/).click(); await step(page, 1);
  expect(await page.evaluate(() => (window.game!.state as PlayerView).pop)).toBe(6);
});

test('a touch on the small map moves the view there', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => window.game!.camera!);
  const box = (await page.locator('.minimap canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await step(page, 1);
  const after = await page.evaluate(() => window.game!.camera!);
  expect(Math.hypot(after.x - 32, after.y - 32)).toBeLessThan(3);
  expect(Math.hypot(before.x - 32, before.y - 32)).toBeGreaterThan(10);
});

test('touching a villager chooses it, and touching the ground sends it there', async ({ page }) => {
  await open(page);
  const spot = await page.evaluate(() => { const v = window.game!.state as PlayerView, u = v.units.find(x => x.owner === v.me.id)!; return { id: u.id, ...window.game!.toScreen!(u.pos) }; });
  await page.mouse.click(spot.x, spot.y - 8); await step(page, 1);
  await expect(page.locator('.chosen')).toBeVisible();
  await page.waitForTimeout(400);
  await page.mouse.click(300, 100); await step(page, 1);
  expect(await page.evaluate(id => (window.game!.state as PlayerView).units.find(u => u.id === id)!.order.t, spot.id)).toBe('move');
});

for (const [width, height] of [[844, 390], [667, 375]]) test(`every button is big enough and none overlap at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page);
  for (const menu of [null, 'Construir', 'Aldeões', 'Treinar']) {
    if (menu) { await button(page, menu).click(); await step(page, 1); }
    const boxes = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#ui button, #ui .minimap')].filter(b => b.offsetParent && getComputedStyle(b).visibility !== 'hidden').map(b => { const r = b.getBoundingClientRect(); return { n: b.textContent!.trim() || b.getAttribute('aria-label') || b.className, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
    for (const a of boxes) {
      expect(a.r - a.l, `${a.n} is wide enough`).toBeGreaterThanOrEqual(44); expect(a.b - a.t, `${a.n} is tall enough`).toBeGreaterThanOrEqual(44);
      for (const b of boxes) if (a !== b) expect(Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1, `${a.n} over ${b.n}`).toBe(false);
    }
    if (menu) await button(page, 'Fechar').click();
  }
});
