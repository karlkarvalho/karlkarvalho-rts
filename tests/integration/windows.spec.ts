// Every window of the game opens in the middle of the screen, with nothing marked that the player did not choose.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const shoot = (page: Page, name: string) => process.env.EVIDENCE ? page.screenshot({ path: `production/qa/evidence/${name}.png` }) : null;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
async function open(page: Page, query: string): Promise<void> {
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`);
  await expect.poll(() => page.evaluate(() => typeof window.game?.step), { timeout: 20_000 }).toBe('function');
}
/** The open window is as far from the left as from the right, and from the top as from the bottom; none of its buttons looks chosen. */
async function middle(page: Page, what: string): Promise<void> {
  const now = await page.locator('dialog[open]').last().evaluate(d => {
    const r = d.getBoundingClientRect(), ringed = [...d.querySelectorAll('button')].filter(b => b.matches(':focus-visible')).length;
    return { across: r.left - (innerWidth - r.right), down: r.top - (innerHeight - r.bottom), top: r.top, spills: d.scrollHeight > d.clientHeight + 1, ringed };
  });
  expect(Math.abs(now.across), `${what}, across`).toBeLessThanOrEqual(2); expect(Math.abs(now.down), `${what}, up and down`).toBeLessThanOrEqual(2);
  expect(now.top, what).toBeGreaterThanOrEqual(0); expect(now.ringed, `${what}, a button marked by itself`).toBe(0);
}

for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) test(`every window opens in the middle at ${w} by ${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await open(page, 'manual=1&seed=1');
  await page.waitForFunction(() => (window.game!.drawn?.calls ?? 0) > 5, null, { timeout: 20_000 });
  const close = () => page.keyboard.press('Escape');
  await button(page, /^Civilização/).click(); await middle(page, 'civilizations'); await shoot(page, `52-civilizacoes-${w}`); await close();
  await button(page, /Desafio do dia/).click(); await middle(page, 'challenge of the day'); await shoot(page, `53-comandante-${w}`); await close();
  await button(page, 'Tenho um código').click(); await middle(page, 'code'); await close();
  await button(page, /^Perfil|^O teu perfil/).click(); await middle(page, 'profile'); expect(await page.locator('dialog.profile').evaluate(d => [...d.querySelectorAll('.profile-side, .profile-side *, .look-choice')].filter(e => !e.matches('.who-name') /* a long name ends in dots */ && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.className || e.tagName))).toEqual([]); await shoot(page, `54-perfil-${w}`); await page.locator('dialog.profile').getByRole('button', { name: 'Mudar: A tua alcunha' }).click(); await middle(page, 'name'); await close(); await close();
  await button(page, 'Partida com amigos').click(); await middle(page, 'news');
});
test('the windows of a match open in the middle', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await open(page, 'manual=1&seed=1&scene=feudal');
  await expect.poll(() => page.evaluate(() => window.game!.scene), { timeout: 20_000 }).toBe('match'); await step(page, 2);
  await button(page, 'Menu').click(); await middle(page, 'menu'); await button(page, 'Desistir').click(); await middle(page, 'are you sure');
  await button(page, 'Desistir').last().click(); await step(page, 80);
  await button(page, 'Cartão para partilhar').click(); await expect(page.locator('.shot')).toBeVisible(); await middle(page, 'card');
});
test('a window one writes in stays in sight above the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await open(page, 'manual=1&seed=1'); await button(page, 'Tenho um código').click();
  await page.evaluate(() => { const v = window.visualViewport!; Object.defineProperty(v, 'height', { configurable: true, value: 215 }); v.dispatchEvent(new Event('resize')); });
  const r = (await page.locator('dialog[open]').boundingBox())!, field = (await page.locator('dialog[open] input').boundingBox())!;
  expect(r.y).toBeGreaterThanOrEqual(0); expect(field.y + field.height).toBeLessThan(215); if (r.height < 207) expect(Math.abs(r.y - (215 - r.y - r.height))).toBeLessThanOrEqual(2);
});
