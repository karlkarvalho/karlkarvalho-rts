// Every window of the game opens in the middle of the screen, with nothing marked that the player did not choose.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const shoot = (page: Page, name: string) => process.env.EVIDENCE ? page.screenshot({ path: `production/qa/evidence/${name}.png` }) : null;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
/** Opens the game as somebody called Rita, or, unless `named`, as a phone that never had a name. */
async function open(page: Page, query: string, named = true): Promise<void> {
  if (named) await page.addInitScript(() => { if (!localStorage.getItem('tres-eras.alcunha')) localStorage.setItem('tres-eras.alcunha', 'Rita'); localStorage.setItem('tres-eras.alcunha-escolhida', '1'); });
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

/** A window one writes in leaves the rest of the screen to the phone's keyboard, from the moment it opens. */
async function atTop(page: Page): Promise<void> { const r = (await page.locator('dialog[open]:has(input)').boundingBox())!, w = page.viewportSize()!.width; expect(r.y).toBeCloseTo(4, 0); expect(Math.abs(r.x - (w - r.x - r.width))).toBeLessThanOrEqual(2); }

for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) test(`every window opens in the middle at ${w} by ${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await open(page, 'manual=1&seed=1');
  await page.waitForFunction(() => (window.game!.drawn?.calls ?? 0) > 5, null, { timeout: 20_000 });
  const close = () => page.keyboard.press('Escape');
  await button(page, /^Civilização/).click(); await middle(page, 'civilizations'); await shoot(page, `52-civilizacoes-${w}`); await close();
  await button(page, /Desafio do dia/).click(); await middle(page, 'challenge of the day'); await shoot(page, `53-comandante-${w}`); await close();
  await button(page, 'Tenho um código').click(); await middle(page, 'code'); await page.keyboard.type('bcd'); await shoot(page, `62-codigo-${w}`);
  const pad = page.locator('dialog[open]'), small = await pad.getByRole('button').evaluateAll((all, [w, h]) => all.map(b => ({ b: b.textContent, r: b.getBoundingClientRect() })).filter(({ r }) => r.width < 44 || r.height < 44 || r.left < 0 || r.top < 0 || r.right > w || r.bottom > h).map(x => x.b), [w, h]);
  await expect(pad.getByRole('button')).toHaveCount(24); expect(small).toEqual([]); expect(await pad.evaluate(d => d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1 || [...d.querySelectorAll('button')].some(b => b.scrollWidth > b.clientWidth + 1))).toBe(false); await expect(pad.locator('input')).toHaveCount(0); await close();
  await button(page, /^Perfil|^O teu perfil/).click(); await middle(page, 'profile'); expect(await page.locator('dialog.profile').evaluate(d => [...d.querySelectorAll('.profile-side, .profile-side *, .look-choice')].filter(e => !e.matches('.who-name') /* a long name ends in dots */ && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.className || e.tagName))).toEqual([]); await shoot(page, `54-perfil-${w}`); await page.locator('dialog.profile').getByRole('button', { name: 'Mudar: A tua alcunha' }).click(); await atTop(page); await close(); await close();
  await button(page, 'Partida com amigos').click(); await middle(page, 'news');
});
for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) test(`whoever has no name is asked for one, all of it in sight at ${w} by ${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await open(page, 'manual=1&seed=1', false);
  await page.waitForFunction(() => (window.game!.drawn?.calls ?? 0) > 5, null, { timeout: 20_000 });
  const pick = button(page, 'Escolher alcunha'), box = (await pick.boundingBox())!; expect(box.height).toBeGreaterThanOrEqual(44); expect(box.x + box.width).toBeLessThanOrEqual(w); expect(await page.locator('.home-more, .home-more *').evaluateAll(all => all.filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length)).toBe(0);
  await pick.click(); await atTop(page); await expect(page.locator('dialog[open]')).toContainText('Escolhe uma alcunha para jogares com outras pessoas.'); await page.keyboard.press('Escape');
  await button(page, /^Perfil/).click(); const profile = page.locator('dialog.profile'); await expect(profile.getByRole('button', { name: 'Escolher alcunha' })).toBeVisible(); await middle(page, 'profile');
  await profile.getByRole('button', { name: 'Escolher alcunha' }).click(); await page.getByRole('textbox', { name: 'A tua alcunha' }).fill('Rita'); await button(page, 'Guardar').click(); await expect(page.locator('.who-name')).toHaveText('Rita'); await expect(page.locator('.nick b')).toHaveText('Rita');
});
test('the windows of a match open in the middle', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await open(page, 'manual=1&seed=1&scene=feudal');
  await expect.poll(() => page.evaluate(() => window.game!.scene), { timeout: 20_000 }).toBe('match'); await step(page, 2);
  await button(page, 'Menu').click(); await middle(page, 'menu'); await button(page, 'Desistir').click(); await middle(page, 'are you sure');
  await button(page, 'Desistir').last().click(); await step(page, 80);
  await button(page, 'Cartão para partilhar').click(); await expect(page.locator('.shot')).toBeVisible(); await middle(page, 'card');
});
test('a window one writes in stays in sight above the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await open(page, 'manual=1&seed=1'); await button(page, /^Mudar/).click(); await atTop(page);
  // What Safari tells: the keyboard leaves this much, and the page may have been scrolled under it.
  const leaves = (height: number, offset = 0) => page.evaluate(([height, offset]) => { const v = window.visualViewport!; for (const [k, value] of Object.entries({ height, offsetTop: offset, pageTop: offset })) Object.defineProperty(v, k, { configurable: true, value }); v.dispatchEvent(new Event('resize')); }, [height, offset]);
  const top = async (what: string) => (await page.locator(`dialog[open]${what}`).boundingBox())!;
  await leaves(215); await atTop(page); const field = await top(' input'); expect(field.y + field.height).toBeLessThan(215);
  await leaves(215, 60); expect((await top('')).y).toBeCloseTo(64, 0);
  // Not even room for the title: the field goes first.
  await leaves(60); expect((await top(' input')).y).toBeCloseTo(4, 0);
});
