// From the first screen to the last, as a person on a phone goes through them.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });

async function open(page: Page, query = 'manual=1&seed=1'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`);
  await expect.poll(() => page.evaluate(() => typeof window.game?.step)).toBe('function');
  return errors;
}
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
const inMatch = (page: Page) => expect.poll(() => page.evaluate(() => window.game!.scene), { timeout: 20_000 }).toBe('match');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const scene = (page: Page): Promise<string> => page.evaluate(() => window.game!.scene);
/** Lets the search run its course; it may take up to fifteen seconds of the game's clock. */
async function meet(page: Page): Promise<string> {
  await expect(page.getByText('À procura de adversário')).toBeVisible();
  let who = '';
  for (let i = 0; i < 40 && await scene(page) !== 'match'; i++) { who = await page.locator('.versus .theirs').textContent() || who; await step(page, 10); }
  await inMatch(page); await step(page, 1);
  return who;
}
async function play(page: Page): Promise<string> { await button(page, 'Jogar').click(); return meet(page); }
const trees = (page: Page): Promise<string> => page.evaluate(() => (window.game!.state as PlayerView).nodes.map(n => `${n.at.x},${n.at.y}`).join(' '));

test('one touch on Jogar finds an opponent and leads to a match', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByRole('heading', { name: 'Três Eras' })).toBeVisible();
  await play(page);
  await expect(button(page, 'Construir')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a phone held upright is asked to turn, and the match goes on', async ({ page }) => {
  await open(page); await play(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText('Roda o telemóvel')).toBeVisible();
  const before = await page.evaluate(() => (window.game!.state as PlayerView).tick);
  await step(page, 10);
  expect(await page.evaluate(() => (window.game!.state as PlayerView).tick)).toBe(before + 10);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByText('Roda o telemóvel')).toBeHidden();
});

test('resigning asks first, then shows the defeat and starts another map', async ({ page }) => {
  await open(page); await play(page);
  const first = await trees(page);
  await button(page, 'Menu').click();
  await button(page, 'Desistir').click();
  await button(page, 'Continuar a jogar').click();
  expect(await page.evaluate(() => (window.game!.state as PlayerView).result)).toBeNull();
  await button(page, 'Menu').click(); await button(page, 'Desistir').click();
  await expect(page.getByText('Desistir da partida?')).toBeVisible();
  await button(page, 'Desistir').click();
  await step(page, 40);
  await expect(page.getByRole('heading', { name: 'Derrota' })).toBeVisible();
  for (const row of ['Pontos', 'Recursos recolhidos', 'Tropas treinadas', 'Inimigos derrotados', 'Edifícios construídos']) await expect(page.getByRole('rowheader', { name: row })).toBeVisible();
  if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/etapa1-fim.png' });
  await button(page, 'Jogar outra vez').click(); await meet(page);
  expect(await trees(page)).not.toBe(first);
  await expect(page.getByRole('heading', { name: 'Derrota' })).toBeHidden();
});

test('the card of a match shows its winner, and can be kept', async ({ page }) => {
  await open(page); await play(page); await step(page, 1500);
  await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').click(); await step(page, 40);
  await expect(page.locator('.end tbody tr')).toHaveCount(8); await page.screenshot({ path: 'production/qa/evidence/20-fim-resumo.png' });
  await button(page, 'Cartão para partilhar').click(); const card = page.getByRole('img', { name: /Cartão da partida/ }); await expect(card).toBeVisible({ timeout: 15_000 });
  expect(await card.evaluate(async (i: HTMLImageElement) => { await i.decode(); return [i.naturalWidth, i.naturalHeight]; })).toEqual([1080, 1350]);
  await page.screenshot({ path: 'production/qa/evidence/24-cartao-janela.png' });
  const got = page.waitForEvent('download'); await page.getByRole('link', { name: 'Descarregar' }).click(); await (await got).saveAs('production/qa/evidence/25-cartao.png');
  await button(page, 'Fechar').last().click(); await button(page, 'Jogar outra vez').click(); await meet(page); // the renderer still draws the map
});

test('the match goes on behind the menu, as it does with another person', async ({ page }) => {
  await open(page); await play(page);
  await button(page, 'Menu').click();
  const before = await page.evaluate(() => (window.game!.state as PlayerView).tick);
  await step(page, 10);
  expect(await page.evaluate(() => (window.game!.state as PlayerView).tick)).toBe(before + 10);
  await button(page, 'Continuar').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('an opponent is searched for, found by name, and another one the next time', async ({ page }) => {
  await open(page);
  const first = await play(page);
  expect(first.length).toBeGreaterThan(2);
  await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').click();
  await step(page, 40);
  await expect(page.getByRole('columnheader', { name: first })).toBeVisible();
  await button(page, 'Jogar outra vez').click();
  const second = await meet(page);
  expect(second.length).toBeGreaterThan(2);
  expect(second).not.toBe(first);
});

test('a search can be given up', async ({ page }) => {
  await open(page);
  await button(page, 'Jogar').click(); await step(page, 5);
  await button(page, 'Cancelar').click();
  await expect(page.getByRole('heading', { name: 'Três Eras' })).toBeVisible();
  await step(page, 200);
  expect(await scene(page)).toBe('home');
});

test('nothing on the screens or in the match says bot', async ({ page }) => {
  await open(page);
  const words: string[] = [], read = async (): Promise<void> => { words.push(await page.evaluate(() => document.querySelector('#ui')!.textContent + JSON.stringify([...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label'))))); };
  await read(); await play(page); await read();
  words.push(await page.evaluate(() => JSON.stringify(window.game!.state)));
  await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').click(); await step(page, 40); await read();
  expect(words.join(' ')).not.toMatch(/\bbot/i);
});

test('the three tips come only with the first match', async ({ page }) => {
  await open(page); await play(page);
  for (let i = 0; i < 3; i++) { await expect(page.locator('.tip')).toBeVisible(); await button(page, 'Percebi').click(); await step(page, 1); }
  await expect(page.locator('.tip')).toBeHidden();
  await page.reload(); await expect.poll(() => page.evaluate(() => typeof window.game?.step)).toBe('function');
  await play(page);
  await expect(page.locator('.tip')).toBeHidden();
});

test('sound waits for a touch and keeps quiet when told to', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { made: number; played: number }; w.made = 0; w.played = 0;
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor(o?: AudioContextOptions) { super(o); w.made++; } };
    for (const k of [OscillatorNode, AudioBufferSourceNode]) { const start = k.prototype.start; k.prototype.start = function (this: AudioScheduledSourceNode, ...a: [number?]) { w.played++; return start.apply(this, a); } as typeof start; }
  });
  await open(page);
  const heard = (): Promise<{ made: number; played: number }> => page.evaluate(() => { const w = window as unknown as { made: number; played: number }; return { made: w.made, played: w.played }; });
  expect(await heard()).toEqual({ made: 0, played: 0 });
  await play(page);
  expect((await heard()).made).toBe(1);
  await button(page, 'Construir').click();
  const loud = (await heard()).played; expect(loud).toBeGreaterThan(0);
  await button(page, 'Fechar').click(); await button(page, 'Menu').click(); await button(page, 'Som ligado').click();
  await button(page, 'Continuar').click();
  const before = (await heard()).played;
  await button(page, 'Construir').click(); await button(page, /^Quinta/).click(); await step(page, 5);
  expect((await heard()).played).toBe(before);
});
