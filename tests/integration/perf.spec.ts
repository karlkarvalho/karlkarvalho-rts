// What a big battle costs the graphics card, counted by the renderer itself.
import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });
const MOST = { calls: 250, triangles: 300_000 };

test('a hundred units fighting stay within what a phone can draw', async ({ page }) => {
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?manual=1&seed=1&scene=battle`);
  await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 20_000 }).toBe('match');
  let calls = 0, triangles = 0;
  for (let i = 0; i < 12; i++) {
    const r = await page.evaluate(() => { window.game!.step(5); return { ...window.game!.drawn!, units: (window.game!.state as PlayerView).units.length }; });
    if (i === 0) expect(r.units).toBeGreaterThanOrEqual(100);
    calls = Math.max(calls, r.calls); triangles = Math.max(triangles, r.triangles);
    if (i === 5 && process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/etapa1-combate.png' });
  }
  console.log(`most in one picture: ${calls} draw calls, ${triangles} triangles`);
  expect(calls).toBeLessThan(MOST.calls);
  expect(triangles).toBeLessThan(MOST.triangles);
});

// The Moors ride the most horses, which weigh the most.
for (const civs of ['', 'moors,moors']) test(`two armies of forty${civs && ' on horseback'}, with three hundred and twenty on the map, stay within what a phone can draw`, async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?manual=1&seed=1&scene=crowd&civs=${civs}`);
  await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 20_000 }).toBe('match');
  const watch = () => page.evaluate(() => { let calls = 0, triangles = 0; const from = performance.now(), units = (window.game!.state as PlayerView).units.length;
    for (let i = 0; i < 12; i++) { window.game!.step(5); calls = Math.max(calls, window.game!.drawn!.calls); triangles = Math.max(triangles, window.game!.drawn!.triangles); }
    return { calls, triangles, units, ms: Math.round((performance.now() - from) / 12) }; });
  // Up to where the armies meet, which opens above the town.
  await page.evaluate(() => window.game!.step(1)); await page.mouse.move(500, 130); await page.mouse.down(); await page.mouse.move(500, 330, { steps: 8 }); await page.mouse.up(); const near = await watch();
  if (process.env.EVIDENCE && !civs) await page.screenshot({ path: 'production/qa/evidence/66-batalha-320.png' });
  expect(near.units).toBeGreaterThanOrEqual(300); expect(near.calls).toBeLessThan(MOST.calls); expect(near.triangles).toBeLessThan(MOST.triangles);
  // The war cry on top of it.
  await page.locator('.cry').click(); const cry = await page.evaluate(() => { let calls = 0, triangles = 0; for (let i = 0; i < 8; i++) { window.game!.step(3); calls = Math.max(calls, window.game!.drawn!.calls); triangles = Math.max(triangles, window.game!.drawn!.triangles); } return { calls, triangles }; }); console.log(`cry ${JSON.stringify(cry)}`);
  expect(cry.calls).toBeLessThan(MOST.calls); expect(cry.triangles).toBeLessThan(MOST.triangles);
  // From as far as one can look there is no limit but that it goes on.
  await page.mouse.move(422, 195); for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 400);
  const far = await watch(); console.log(`near ${JSON.stringify(near)}, far ${JSON.stringify(far)}`); expect(errors).toEqual([]);
});
