// The challenge of the day, and what happens in the middle of a match, as a player meets them.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });
const shoot = (page: Page, name: string) => process.env.EVIDENCE ? page.screenshot({ path: `production/qa/evidence/${name}.png` }) : null;
/** Opens the game as somebody called Rita, or, unless `named`, as a phone that never had a name. */
async function open(page: Page, query = 'manual=1&seed=1', named = true): Promise<string[]> {
  if (named) await page.addInitScript(() => { if (!localStorage.getItem('tres-eras.alcunha')) localStorage.setItem('tres-eras.alcunha', 'Rita'); localStorage.setItem('tres-eras.alcunha-escolhida', '1'); });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`);
  await expect.poll(() => page.evaluate(() => typeof window.game?.step), { timeout: 20_000 }).toBe('function');
  return errors;
}
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const view = <T>(page: Page, f: (v: PlayerView) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.game.state)`) as Promise<T>;
/** Starts the match that is waiting behind the loading screen, however long the models take. */
const inMatch = (page: Page) => expect.poll(async () => { await step(page, 2); return page.evaluate(() => window.game!.scene); }, { timeout: 25_000 }).toBe('match');
async function begin(page: Page): Promise<void> { await button(page, /Desafio do dia/).click(); await button(page, 'Começar').click(); await inMatch(page); }
const trees = (page: Page) => view(page, v => v.nodes.map(n => `${n.at.x},${n.at.y}`).join(' '));
/** Every word of a screen stays inside its box. */
const spills = (page: Page, box: string) => page.locator(box).evaluate(d => [d, ...d.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.className || e.tagName));

for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) test(`the challenge of the day is read whole at ${w} by ${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); const errors = await open(page);
  await page.waitForFunction(() => (window.game!.drawn?.calls ?? 0) > 5, null, { timeout: 20_000 });
  expect(await spills(page, '.home-words')).toEqual([]); await shoot(page, `43-inicio-desafio-${w}`);
  const words = (await page.locator('.home-words').boundingBox())!; expect(words.y).toBeGreaterThanOrEqual(0); expect(words.y + words.height).toBeLessThanOrEqual(h);
  await button(page, /Desafio do dia/).click();
  const box = page.locator('dialog.daily'); await expect(box).toBeVisible(); expect(await spills(page, 'dialog.daily')).toEqual([]);
  const go = (await button(page, 'Começar').boundingBox())!; expect(go.height).toBeGreaterThanOrEqual(44); expect(go.y + go.height).toBeLessThanOrEqual(h);
  await shoot(page, `44-desafio-janela-${w}`); expect(errors).toEqual([]);
});

test('the same challenge is met again on the same day, on the same map, and keeps the best points', async ({ page }) => {
  const errors = await open(page); await begin(page); const first = await trees(page);
  await expect(page.locator('.aims')).toContainText('Desafio do dia'); await expect(button(page, 'Mensagens')).toHaveCount(0); await shoot(page, '45-desafio-partida');
  await step(page, 1300); await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').last().click(); await step(page, 5); await step(page, 40);
  if (process.env.EVIDENCE) { await button(page, 'Cartão para partilhar').click(); await expect(page.locator('.shot')).toBeVisible(); await page.locator('.shot').evaluate((i: HTMLImageElement) => i.decode()); await page.locator('.shot').evaluate((i: HTMLImageElement) => { i.style.cssText = 'position:fixed;inset:0;height:390px;z-index:9'; }); await shoot(page, '50-desafio-cartao'); await page.locator('.card-box').getByRole('button', { name: 'Fechar' }).click(); }
  await expect(page.getByText('Desafio por cumprir')).toBeVisible(); await expect(button(page, 'Outro adversário')).toBeHidden(); await shoot(page, '46-desafio-fim');
  await button(page, 'Tentar outra vez').click(); await inMatch(page); expect(await trees(page)).toBe(first);
  await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').last().click(); await step(page, 5); await step(page, 40);
  await button(page, 'Início').click(); await button(page, /Desafio do dia/).click(); await expect(page.locator('dialog.daily')).toContainText('O teu melhor hoje');
  expect(errors).toEqual([]);
});

test('the challenge of the day asks for no name, and calls whoever has none by "Tu"', async ({ page }) => {
  const errors = await open(page, 'manual=1&seed=1', false); await begin(page); await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.reload(); await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 25_000 }).toBe('match'); // nor after coming back to it
  await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').last().click(); await step(page, 5); await step(page, 40);
  await expect(page.locator('.end thead th.me')).toHaveText('Tu'); expect(errors).toEqual([]);
});

test('a page opened anew goes back to the challenge of the day', async ({ page }) => {
  await open(page); await begin(page); await step(page, 300); const first = await trees(page), tick = await view(page, v => v.tick);
  await page.reload(); await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 25_000 }).toBe('match');
  expect(await trees(page)).toBe(first); expect(await view(page, v => v.tick)).toBeGreaterThanOrEqual(tick - 10);
  await expect(button(page, 'Mensagens')).toHaveCount(0); await button(page, 'Menu').click(); await expect(page.locator('dialog .aim-list li')).toHaveCount(1);
});

test('after a day met, the first screen counts it', async ({ page }) => {
  await page.addInitScript(() => { const d = new Date(), day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); localStorage.setItem('tres-eras.diario', JSON.stringify({ last: day, run: 4, day, best: 2100 })); });
  await open(page); await expect(button(page, 'Desafio do dia: Cumprido, 4 dias')).toBeVisible(); await shoot(page, '47-inicio-cumprido');
});

for (const [w, h] of [[844, 390], [667, 375]]) test(`a cart of gold is seen, named, and taken by the soldiers sent to it, at ${w} by ${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); const errors = await open(page, 'manual=1&seed=1&scene=fortune');
  await expect.poll(() => page.evaluate(() => window.game!.scene), { timeout: 20_000 }).toBe('match'); await step(page, 2);
  const pill = (await button(page, 'Caravana de ouro').boundingBox())!, tip = (await page.locator('.tip').boundingBox())!;
  expect(pill.x).toBeGreaterThanOrEqual(tip.x + tip.width); expect(pill.height).toBeGreaterThanOrEqual(44); // the guide's own button stays free
  await button(page, 'Caravana de ouro').click(); await step(page, 2); await shoot(page, `48-caravana-${w}`);
  const drawn = await page.evaluate(() => window.game!.drawn!); expect(drawn.calls).toBeLessThanOrEqual(250); expect(drawn.triangles).toBeLessThanOrEqual(300_000);
  const gold = await view(page, v => v.me.res.gold);
  await button(page, 'Todos').click();
  const at = await page.evaluate(() => { const g = window.game!, v = g.state as PlayerView; return g.toScreen!(v.fortune.prizes.find(p => p.kind === 'cart')!.at); });
  await page.mouse.click(at.x, at.y); await step(page, 60); await shoot(page, `49-caravana-tropas-${w}`); await step(page, 100);
  expect(await view(page, v => v.fortune.prizes.some(p => p.kind === 'cart'))).toBe(false); expect(await view(page, v => v.me.res.gold)).toBeGreaterThan(gold + 90);
  expect(errors).toEqual([]);
});
