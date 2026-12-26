// A match as the player sees it, on a phone held sideways, driven through window.game.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });

/** Opens the build straight in a match and collects every error. */
async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`);
  await expect.poll(() => page.evaluate(() => typeof window.game?.step === 'function' && window.game.scene === 'match'), { timeout: 20_000 }).toBe(true);
  return errors;
}
const tick = (page: Page): Promise<number> => page.evaluate(() => (window.game!.state as PlayerView).tick);

test('a match opens with five villagers and a Town Centre, and no errors', async ({ page }) => {
  const errors = await open(page, 'seed=1&manual=1&scene=match');
  await page.evaluate(() => window.game!.step(100));
  const mine = await page.evaluate(() => {
    const v = window.game!.state as PlayerView;
    return { villagers: v.units.filter(u => u.owner === v.me.id && u.kind === 'villager').length, centres: v.buildings.filter(b => b.owner === v.me.id && b.kind === 'townCenter').length };
  });
  expect(mine).toEqual({ villagers: 5, centres: 1 });
  expect(errors).toEqual([]);
  if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/etapa1-cena.png' });
});

test('a hidden page stops the match, which goes on from the same moment', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { fakeNow: number; fakeHidden: boolean };
    w.fakeNow = 0; w.fakeHidden = false;
    window.GAME_CLOCK = { now: () => w.fakeNow };
    Object.defineProperty(document, 'hidden', { get: () => w.fakeHidden });
    Object.defineProperty(document, 'visibilityState', { get: () => w.fakeHidden ? 'hidden' : 'visible' });
  });
  await open(page, 'seed=1&scene=match');
  /** Moves the page's clock on in slices, letting the loop run after each. */
  const pass = (seconds: number, slices: number, hidden: boolean): Promise<void> => page.evaluate(async ([s, n, h]) => {
    const w = window as unknown as { fakeNow: number; fakeHidden: boolean };
    if (w.fakeHidden !== h) { w.fakeHidden = h as boolean; document.dispatchEvent(new Event('visibilitychange')); }
    for (let i = 0; i < (n as number); i++) { w.fakeNow += (s as number) / (n as number); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
  }, [seconds, slices, hidden] as const);

  await pass(1, 10, false);
  const before = await tick(page);
  expect(before).toBeGreaterThan(5);
  await pass(60, 6, true);
  expect(await tick(page)).toBe(before);
  await pass(0.1, 1, false);
  expect(await tick(page) - before).toBeLessThanOrEqual(3);
  await pass(1, 10, false);
  expect(await tick(page)).toBeGreaterThan(before + 5);
});
