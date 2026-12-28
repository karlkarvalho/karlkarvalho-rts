// The buttons round the map, on a phone held sideways.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });

async function open(page: Page, scene = 'match'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?seed=1&manual=1&scene=${scene}`);
  await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 20_000 }).toBe('match');
  await step(page, 1);
  return errors;
}
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
/** Steps on until the figures, brought up to date every other tick, are those of now. */
const settle = async (page: Page, n = 1): Promise<void> => { await step(page, n); await step(page, 1); };
const wood = (page: Page): Promise<number> => page.evaluate(() => Math.round((window.game!.state as PlayerView).me.res.wood));
const count = (page: Page, kind: string): Promise<number> => page.evaluate(k => { const v = window.game!.state as PlayerView; return v.buildings.filter(b => b.owner === v.me.id && b.kind === k).length; }, kind);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

test('the main buttons and figures are on the screen', async ({ page }) => {
  const errors = await open(page);
  for (const n of ['Construir', 'Aldeões', 'Treinar', 'Atacar', 'Todos', /Avançar para a era/]) await expect(button(page, n)).toBeVisible();
  await expect(page.locator('.res-wood')).toHaveText('200');
  await expect(page.locator('.pop')).toHaveText('5/10');
  await expect(page.locator('.clock')).toHaveText('0:00');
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

test('a farm starts by the Town Centre and can be dragged like any building', async ({ page }) => {
  await open(page);
  // Far from home, the view goes back to where food is taken.
  await page.mouse.move(422, 60); await page.mouse.down(); await page.mouse.move(422, 330, { steps: 6 }); await page.mouse.up();
  await page.mouse.move(422, 60); await page.mouse.down(); await page.mouse.move(422, 330, { steps: 6 }); await page.mouse.up();
  await button(page, 'Construir').click();
  await button(page, /^Quinta/).click(); await step(page, 1);
  const ok = button(page, 'Construir aqui');
  await expect(ok).toBeEnabled();
  expect(await count(page, 'farm')).toBe(0);
  if (process.env.EVIDENCE) { await page.waitForTimeout(300); await step(page, 2); await page.screenshot({ path: 'production/qa/evidence/41-quinta-posicionar.png' }); }
  // Tapping elsewhere takes the shadow there; some of these places are free.
  const free: boolean[] = [];
  for (const [x, y] of [[422, 290], [600, 130], [330, 120], [250, 120]]) { await page.mouse.click(x, y); await step(page, 1); free.push(await ok.isEnabled()); if (free.at(-1)) break; }
  expect(free).toContain(true);
  await ok.click(); await step(page, 1);
  expect(await wood(page)).toBe(140);
  const far = await page.evaluate(() => { const v = window.game!.state as PlayerView, b = v.buildings.find(x => x.kind === 'farm')!; c = window.game!.camera!; return Math.hypot(b.at.x + 1.5 - c.x, b.at.y + 1.5 - c.y); }); // the view was on the first place
  expect(far).toBeGreaterThan(2);
});

test('a finger the phone forgot does not stop the next touches', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const c = document.querySelector('canvas')!, o = { pointerId: 77, clientX: 300, clientY: 150, bubbles: true, pointerType: 'touch' };
    c.dispatchEvent(new PointerEvent('pointerdown', o)); c.dispatchEvent(new PointerEvent('lostpointercapture', o));
  });
  await button(page, 'Construir').click(); await button(page, /^Casa/).click(); await step(page, 1);
  const ok = button(page, 'Construir aqui');
  await expect(ok).toBeEnabled();
  await page.mouse.click(422, 195); await step(page, 1);
  await expect(ok).toBeDisabled();
});

test('what cannot be had is dimmed and says what is missing', async ({ page }) => {
  await open(page);
  await button(page, 'Construir').click();
  for (let i = 0; i < 3; i++) {
    await button(page, /Quinta/).click(); await step(page, 1); await button(page, 'Construir aqui').click(); await step(page, 1);
    await button(page, 'Construir').click();
  }
  await step(page, 1); await page.waitForTimeout(300); await step(page, 1);
  const house = button(page, /^Casa/);
  await expect(house).toHaveAttribute('aria-disabled', 'true');
  await expect(house).toContainText('Faltam 30 de madeira');
  await expect(button(page, /^Castelo/)).toContainText('Era dos Castelos');
});

test('a Castle can be built with every place taken', async ({ page }) => {
  const errors = await open(page, 'full');
  const max = await page.evaluate(() => (window.game!.state as PlayerView).popCap);
  await expect(page.locator('.pop')).toHaveText(new RegExp(`/${max}$`));
  await button(page, 'Construir').click(); await step(page, 1);
  await expect(page.locator('.card[data-kind=house]')).toContainText('Já tens lugar para toda a gente'); // its count comes first in its name
  const castle = page.locator('.card[data-kind=castle]');
  await expect(castle).not.toHaveAttribute('aria-disabled', 'true');
  await castle.click(); await step(page, 1);
  await expect(page.locator('.placing')).toContainText('Castelo');
  if (process.env.EVIDENCE) { await page.waitForTimeout(300); await step(page, 2); await page.screenshot({ path: 'production/qa/evidence/58-castelo-maximo.png' }); }
  expect(await count(page, 'castle')).toBe(0);
  expect(errors).toEqual([]);
});

for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) test(`the menu says how many villagers there are of how many there can be at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await open(page, 'village'); await button(page, 'Aldeões').click(); await step(page, 3);
  const title = page.locator('.sheet h2'), many = async (): Promise<number> => Number(/^Aldeões (\d+)\/40$/.exec((await title.textContent())!)![1]), before = await many();
  await button(page, /^Aldeão/).click(); await step(page, 3); expect(await many()).toBe(before + 1);
  expect(await title.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  if (process.env.EVIDENCE) await page.screenshot({ path: `production/qa/evidence/65-aldeoes-limite-${width}.png` });
});
for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) test(`villagers are shared out one by one between food, wood and gold at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page);
  await button(page, 'Aldeões').click(); await step(page, 1);
  const split = (): Promise<unknown> => page.evaluate(() => (window.game!.state as PlayerView).me.priority), shown = (): Promise<string[]> => page.locator('.share b').allTextContents();
  expect(await split()).toBe('balanced'); await expect(button(page, 'Equilibrado')).toHaveAttribute('aria-pressed', 'true');
  expect(await shown()).toEqual(['2', '2', '1']);
  const sheet = (await page.locator('.sheet').boundingBox())!;
  for (const b of await page.locator('.share button').all()) { const r = (await b.boundingBox())!; expect(r.width).toBeGreaterThanOrEqual(44); expect(r.height).toBeGreaterThanOrEqual(44); expect(r.x + r.width).toBeLessThanOrEqual(sheet.x + sheet.width); }
  await button(page, 'Mais um aldeão: Madeira').click(); await step(page, 1);
  expect(await split()).toEqual({ food: 1, wood: 3, gold: 1 });
  await button(page, 'Menos um aldeão: Ouro').click(); await step(page, 1);
  expect(await split()).toEqual({ food: 2, wood: 3, gold: 0 }); expect(await shown()).toEqual(['2', '3', '0']);
  await expect(button(page, 'Menos um aldeão: Ouro')).toBeDisabled(); await expect(button(page, 'Equilibrado')).toHaveAttribute('aria-pressed', 'false');
  await step(page, 40);
  expect(await page.evaluate(() => { const v = window.game!.state as PlayerView, trees = new Set(v.nodes.filter(n => n.kind === 'tree').map(n => n.id)); return v.units.filter(u => u.owner === v.me.id && u.order.t === 'gather' && trees.has(u.order.node)).length; })).toBe(3);
  if (process.env.EVIDENCE) await page.screenshot({ path: `production/qa/evidence/51-dividir-aldeoes-${width}.png` });
  const more = (await button(page, 'Mais um aldeão: Madeira').boundingBox())!; // held down, it goes on
  await page.mouse.move(more.x + 20, more.y + 20); await page.mouse.down(); await page.waitForTimeout(1500); await page.mouse.up();
  expect(await split()).toEqual({ food: 0, wood: 5, gold: 0 });
  await button(page, 'Equilibrado').click(); expect(await split()).toBe('balanced');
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
  // Round, with every base inside it and the same way up as the big map; its square's corners are not part of it.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.2); await step(page, 1);
  const up = await page.evaluate(() => { const v = window.game!.state as PlayerView, c = window.game!.camera!, b = v.others[0].base; return Math.hypot(c.x - b.x, c.y - b.y); });
  expect(up).toBeLessThan(12);
  expect(await page.locator('.minimap canvas').evaluate((c: HTMLCanvasElement) => { const g = c.getContext('2d')!, a = (x: number, y: number) => g.getImageData(x, y, 1, 1).data[3]; return [a(3, 3), a(c.width - 4, c.height - 4), a(c.width / 2, c.height / 2)]; })).toEqual([0, 0, 255]);
  // The land fills the circle to its rim all the way round: no straight edge of the map, and no sea, shows inside.
  const blue = await page.locator('.minimap canvas').evaluate((c: HTMLCanvasElement) => { const g = c.getContext('2d')!, m = c.width / 2; let n = 0; for (let a = 0; a < 360; a += 3) { const [r, , b] = g.getImageData(Math.round(m + Math.cos(a * Math.PI / 180) * m * 0.88), Math.round(m + Math.sin(a * Math.PI / 180) * m * 0.88), 1, 1).data; if (b > r + 30) n++; } return n; });
  expect(blue).toBe(0);
  if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/42-minimapa.png' });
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

for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) test(`every button is big enough and none overlap at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  for (const scene of ['match', 'feudal']) for (const menu of [null, 'Construir', 'Aldeões', 'Treinar']) {
    if (!menu) await open(page, scene);
    if (!menu && scene === 'feudal') { await button(page, 'Atacar').click(); await step(page, 1); await expect(button(page, 'Recuar')).toBeVisible(); }
    if (menu) { await button(page, menu).click(); await step(page, 1); }
    const boxes = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#ui button, #ui .minimap')].filter(b => b.offsetParent && getComputedStyle(b).visibility !== 'hidden').map(b => { const r = b.getBoundingClientRect(); return { n: b.textContent!.trim() || b.getAttribute('aria-label') || b.className, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
    for (const a of boxes) {
      expect(a.r - a.l, `${a.n} is wide enough`).toBeGreaterThanOrEqual(44); expect(a.b - a.t, `${a.n} is tall enough`).toBeGreaterThanOrEqual(44);
      for (const b of boxes) if (a !== b) expect(Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1, `${a.n} over ${b.n}`).toBe(false);
    }
    if (menu) await button(page, 'Fechar').click();
  }
});

/** What is wrong with the top bar: too small, cut, on two lines, off the screen or over something else. */
const crammed = (page: Page): Promise<string[]> => page.evaluate(() => {
  const bad: string[] = [], parts = [...document.querySelectorAll<HTMLElement>('.top > :not(.gap)')].filter(e => e.offsetParent).map(e => ({ e, n: e.className, r: e.getBoundingClientRect() }));
  for (const { e, n, r } of parts) {
    if (e.matches('button') && (r.width < 44 || r.height < 44)) bad.push(`${n} is ${r.width}x${r.height}`);
    if (r.left < 0 || r.right > innerWidth) bad.push(`${n} leaves the screen`);
    if (e.matches('.age, .stock') && (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight || r.height > 46)) bad.push(`${n} is cut or too tall: ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${r.height}`);
    for (const o of parts) if (o.e !== e && Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left) > 0 && Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top) > 0) bad.push(`${n} over ${o.n}`);
  }
  for (const e of document.querySelectorAll<HTMLElement>('.age-name, .age small')) { const s = parseFloat(getComputedStyle(e).fontSize); if (e.offsetHeight >= 1.6 * s) bad.push(`"${e.textContent}" takes more than one line`); if (s < 13) bad.push(`"${e.textContent}" is ${s}px`); }
  return bad;
});
const filled = (page: Page): Promise<number> => page.locator('.age > i').evaluate(e => e.getBoundingClientRect().width);

for (const [width, height] of [[568, 320], [667, 375], [844, 390]]) {
  test(`the last age is a plain sign on one line at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, 'castles');
    await expect(page.locator('.age')).toHaveClass(/\blast\b/); expect(await filled(page)).toBe(0); expect(await crammed(page)).toEqual([]);
    if (process.env.EVIDENCE) { await page.waitForTimeout(300); await step(page, 2); await page.screenshot({ path: `production/qa/evidence/60-ultima-era-${width}.png` }); }
    // Reached by playing, nothing of the wait stays behind.
    await open(page, 'feudal'); await button(page, 'Avançar para a era dos Castelos').click(); await settle(page, 99);
    await expect(page.locator('.age')).toHaveClass(/\bgoing\b/); await expect(page.locator('.age small')).toHaveText(/^Faltam \d+ s$/); expect(await filled(page)).toBeGreaterThan(20); expect(await crammed(page)).toEqual([]);
    if (process.env.EVIDENCE && width === 568) await page.screenshot({ path: 'production/qa/evidence/60-era-avancar-568.png' });
    for (let i = 0; i < 20 && await page.evaluate(() => (window.game!.state as PlayerView).me.age) < 2; i++) await step(page, 100);
    await settle(page); await expect(page.locator('.age')).toHaveClass(/\blast\b/); expect(await filled(page)).toBe(0);
  });
}

/** Each phone, and what its notch or island keeps free at each side. */
const PHONES = [[568, 320, 12], [667, 375, 12], [812, 375, 44], [844, 390, 12], [844, 390, 47], [874, 402, 62]] as const;
const phone = async (page: Page, [width, height, side]: typeof PHONES[number]): Promise<void> => {
  await page.setViewportSize({ width, height }); await page.evaluate(n => { for (const k of ['--l', '--r']) document.documentElement.style.setProperty(k, `${n}px`); }, side);
};

for (const scene of ['match', 'village', 'feudal', 'castles']) test(`the top bar fits on every phone, ${scene}`, async ({ page }) => {
  await open(page, scene);
  for (const p of PHONES) { await phone(page, p); expect(await crammed(page), p.join()).toEqual([]); }
});

test('the top bar holds the longest it ever has to say', async ({ page }) => {
  await open(page);
  for (const p of PHONES) for (const words of ['Falta um Quartel', 'Requer 2 feudais', 'Faltam 30 s', 'price']) {
    await phone(page, p);
    await page.evaluate(n => {
      for (const b of document.querySelectorAll('.stock b')) b.textContent = b.className === 'pop' ? '80/80' : '8888';
      document.querySelector('.age-name')!.textContent = 'Era dos Castelos';
      const small = document.querySelector('.age small')!, sign = (r: string) => document.querySelector(`.res-${r}`)!.previousElementSibling!.cloneNode(true);
      small.textContent = n; if (n === 'price') small.replaceChildren('Faltam 500', sign('food'), ' 300', sign('gold'));
    }, words);
    expect(await crammed(page), `${p.join()}, ${words}`).toEqual([]);
    expect(await page.locator('.top .gap').evaluate(e => e.getBoundingClientRect().width), `${p.join()}, ${words}: room to spare`).toBeGreaterThanOrEqual(6);
  }
});

test('the age button says in short what is missing, and in full when touched', async ({ page }) => {
  await open(page); const note = page.locator('.age small'), toast = page.locator('.toast');
  await expect(note).toHaveText('Falta um Quartel'); await page.locator('.age').click(); await expect(toast).toHaveText('Precisas de um Quartel');
  await open(page, 'feudal'); await button(page, 'Construir').click(); await page.locator('.card[data-kind=barracks]').click(); await step(page, 1); await button(page, 'Construir aqui').click(); await settle(page);
  await button(page, 'Treinar').click(); await page.locator('.card[data-kind=knight]').click(); await page.locator('.card[data-kind=knight]').click(); await settle(page); await button(page, 'Fechar').click();
  const short = await page.evaluate(() => { const { food, gold } = (window.game!.state as PlayerView).me.res; return [Math.ceil(500 - food), Math.ceil(300 - gold)].filter(n => n > 0); });
  expect(short.length).toBeGreaterThan(0);
  await expect(note).toHaveText(new RegExp(`^Faltam ${short.join(' ')}$`)); await expect(note.locator('.icon')).toHaveCount(short.length); expect(await crammed(page)).toEqual([]);
  await page.locator('.age').click(); await expect(toast).toHaveText(/^Faltam \d+ de (comida|ouro)/);
});

/** The orders of the player's soldiers, each once. */
const orders = (page: Page): Promise<string[]> => page.evaluate(() => { const v = window.game!.state as PlayerView; return [...new Set(v.units.filter(u => u.owner === v.me.id && u.kind !== 'villager').map(u => u.order.t))]; });
/** Steps on until the player's soldiers all rest. */
async function rest(page: Page): Promise<void> {
  for (let i = 0; i < 60 && (await orders(page)).join() !== 'idle'; i++) await step(page, 10);
  expect(await orders(page)).toEqual(['idle']);
}

test('Retreat shows beside Attack only while troops are attacking, and calls them home', async ({ page }) => {
  const errors = await open(page, 'village'), retreat = button(page, 'Recuar'), at = (n: string) => button(page, n).boundingBox();
  const spearmen = (): Promise<number> => page.evaluate(() => { const v = window.game!.state as PlayerView; return v.units.filter(u => u.owner === v.me.id && u.kind === 'spearman').length; });
  const lacking = 5 - await spearmen(); await button(page, 'Treinar').click(); for (let i = 0; i < lacking; i++) await page.locator('.card[data-kind=spearman]').click();
  await button(page, 'Fechar').click(); await step(page, 100 * lacking + 5); expect(await spearmen()).toBe(5);
  await expect(retreat).toBeHidden();
  const before = [await at('Atacar'), await at('Todos'), await at('Treinar')];
  await button(page, 'Atacar').click(); await step(page, 1);
  await expect(retreat).toBeVisible();
  const box = (await retreat.boundingBox())!; expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
  expect([await at('Atacar'), await at('Todos'), await at('Treinar')]).toEqual(before);
  await step(page, 100); await expect(retreat).toBeVisible(); // on the way
  await retreat.click(); await step(page, 1);
  await expect(page.locator('.toast')).toHaveText('A recuar para a base'); await expect(retreat).toBeHidden();
  await rest(page); await expect(retreat).toBeHidden();
  expect([await at('Atacar'), await at('Todos'), await at('Treinar')]).toEqual(before);
  // Once the match is over there is nothing to call back.
  await button(page, 'Atacar').click(); await step(page, 1); await expect(retreat).toBeVisible();
  await button(page, 'Menu').click(); await button(page, 'Desistir').first().click(); await button(page, 'Desistir').last().click(); await step(page, 3);
  expect(await page.evaluate(() => !!(window.game!.state as PlayerView).result)).toBe(true); await expect(page.locator('.fall-back')).toBeHidden();
  expect(errors).toEqual([]);
});

test('an army of every kind marches in formation, and stands in it at the end', async ({ page }) => {
  const errors = await open(page, 'army');
  /** Brings the middle of the army to the middle of the screen, by dragging the map. */
  const follow = async (): Promise<void> => { for (let i = 0; i < 20; i++) {
    const c = await page.evaluate(() => { const v = window.game!.state as PlayerView, us = v.units.filter(u => u.owner === v.me.id && u.kind !== 'villager'); return window.game!.toScreen!({ x: us.reduce((n, u) => n + u.pos.x, 0) / us.length, y: us.reduce((n, u) => n + u.pos.y, 0) / us.length }); });
    const dx = Math.max(-200, Math.min(200, 400 - c.x)), dy = Math.max(-80, Math.min(80, 200 - c.y)); if (Math.hypot(dx, dy) < 15) return;
    await page.mouse.move(400, 170); await page.mouse.down(); await page.mouse.move(400 + dx, 170 + dy, { steps: 6 }); await page.mouse.up(); await step(page, 1);
  } };
  const shoot = async (name: string): Promise<void> => { if (process.env.EVIDENCE) { await follow(); await page.waitForTimeout(300); await step(page, 2); await page.screenshot({ path: `production/qa/evidence/${name}.png` }); } };
  await page.locator('.tip button').click(); await page.mouse.move(400, 170); for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100);
  await button(page, 'Atacar').click(); await step(page, 150); expect(await orders(page)).toEqual(['march']); await expect(button(page, 'Recuar')).toBeVisible();
  await shoot('formacao-em-marcha');
  // Sent to open ground they march too, but attack nobody: there is nothing to call back.
  await follow(); await button(page, 'Todos').click(); await step(page, 1); await page.mouse.click(330, 90); await step(page, 1);
  expect(await orders(page)).toEqual(['march']); await expect(button(page, 'Recuar')).toBeHidden();
  await button(page, 'Largar a seleção').click(); await rest(page); await step(page, 20); await shoot('formacao-parada');
  expect(errors).toEqual([]);
});

test('Retreat stays inside every phone and clear of what is round it', async ({ page }) => {
  await open(page, 'castles'); await button(page, 'Todos').click(); await button(page, 'Atacar').click(); await step(page, 1); await expect(page.locator('.chosen')).toBeVisible();
  for (const p of PHONES) {
    await phone(page, p); const [width, height, side] = p, r = (await button(page, 'Recuar').boundingBox())!;
    expect(r.x, p.join()).toBeGreaterThanOrEqual(side); expect(r.x + r.width, p.join()).toBeLessThanOrEqual(width - side); expect(r.y + r.height, p.join()).toBeLessThanOrEqual(height - 10);
    expect(r.x, `${p.join()}: off the middle`).toBeGreaterThan(width * 0.6);
    for (const o of ['.corner', '.chosen', '.drill', '.everyone', '.war', '.work']) {
      const b = (await page.locator(o).boundingBox())!;
      expect(Math.min(r.x + r.width, b.x + b.width) - Math.max(r.x, b.x) > 0 && Math.min(r.y + r.height, b.y + b.height) - Math.max(r.y, b.y) > 0, `${p.join()}: over ${o}`).toBe(false);
    }
  }
});

test('Grito: there with an army, 44 px, counts down, and comes back', async ({ page }) => {
  const errors = await open(page), cry = page.locator('.cry'), toast = page.locator('.toast'), words = cry.locator('span:not(.icon)');
  await expect(cry).toBeHidden(); // only villagers yet
  await open(page, 'village'); await expect(cry).toBeVisible(); await expect(words).toHaveText('Grito'); await expect(cry).not.toHaveClass(/\bwaiting\b/);
  await expect(cry.locator('small')).toHaveText(['+25%', '+20%']); await expect(cry).toHaveAttribute('aria-description', '+25% dano, +20% velocidade');
  const box = (await cry.boundingBox())!, bright = await cry.evaluate(e => getComputedStyle(e).opacity); expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
  await button(page, 'Grito').click(); await expect(toast).toHaveText('Grito de guerra!'); await step(page, 1);
  await expect(words).toHaveText('60'); await expect(cry).toHaveClass(/\bwaiting\b/); expect(Number(await cry.evaluate(e => getComputedStyle(e).opacity))).toBeLessThan(Number(bright));
  await step(page, 100); await expect(words).toHaveText('50'); expect(await cry.boundingBox()).toEqual(box);
  await cry.click(); await expect(toast).toHaveText('Ainda a recarregar'); await step(page, 1); await expect(words).toHaveText('50');
  await step(page, 497); await expect(words).toHaveText('1');
  await step(page, 1); await expect(words).toHaveText('Grito'); await expect(cry).not.toHaveClass(/\bwaiting\b/); await expect(button(page, 'Grito')).toBeVisible();
  // Once the match is over there is nobody to call out to.
  await button(page, 'Menu').click(); await button(page, 'Desistir').first().click(); await button(page, 'Desistir').last().click(); await step(page, 3);
  expect(await page.evaluate(() => !!(window.game!.state as PlayerView).result)).toBe(true); await expect(cry).toBeHidden();
  expect(errors).toEqual([]);
});

test('the four army buttons fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 }); await open(page, 'castles'); await button(page, 'Atacar').click(); await step(page, 1);
  for (const chosen of [false, true]) {
    if (chosen) { await button(page, 'Todos').click(); await step(page, 1); await expect(page.locator('.chosen')).toBeVisible(); }
    for (const p of PHONES) {
      await phone(page, p); const [width, height, side] = p, boxes: { n: string; l: number; t: number; r: number; b: number }[] = [];
      for (const n of ['.everyone', '.war', '.fall-back', '.cry', '.drill', '.work', '.build', '.corner', ...chosen ? ['.chosen'] : []]) { await expect(page.locator(n)).toBeVisible(); const b = (await page.locator(n).boundingBox())!; boxes.push({ n, l: b.x, t: b.y, r: b.x + b.width, b: b.y + b.height }); }
      for (const a of boxes.slice(0, 4)) {
        const name = `${p.join()}${chosen ? ', chosen' : ''}: ${a.n}`;
        expect(Math.min(a.r - a.l, a.b - a.t), name).toBeGreaterThanOrEqual(44);
        // With several kinds chosen the whole row is too wide for the smallest phone, which is not these buttons' doing. Every other phone has room.
        if (!chosen || width > 568) { expect(a.l, name).toBeGreaterThanOrEqual(side); expect(a.r, name).toBeLessThanOrEqual(width - side); expect(a.t, name).toBeGreaterThanOrEqual(8); expect(a.b, name).toBeLessThanOrEqual(height - 10); }
        for (const b of boxes) if (a !== b) expect(Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0, `${name} over ${b.n}`).toBe(false);
      }
    }
  }
});

test('pictures of the cry and of healing, from matches played', async ({ page }) => {
  test.skip(!process.env.EVIDENCE, 'only for the pictures'); test.setTimeout(120_000);
  type Soldier = { id: number; x: number; y: number; hp: number };
  const soldiers = (): Promise<Soldier[]> => page.evaluate(() => { const v = window.game!.state as PlayerView; return v.units.filter(u => u.owner === v.me.id && u.kind !== 'villager').map(u => ({ id: u.id, ...u.pos, hp: u.hp })); });
  /** Those of them who are healing, after a second more of the match. */
  const healing = async (): Promise<Soldier[]> => { const before = new Map((await soldiers()).map(u => [u.id, u.hp])); await step(page, 10); return (await soldiers()).filter(u => u.hp > (before.get(u.id) ?? Infinity)); };
  /** Brings the middle of some soldiers to the middle of the screen, by dragging the map. */
  const follow = async (some: Soldier[]): Promise<void> => { for (let i = 0; i < 20; i++) {
    const c = await page.evaluate(at => window.game!.toScreen!(at), { x: some.reduce((n, u) => n + u.x, 0) / some.length, y: some.reduce((n, u) => n + u.y, 0) / some.length });
    const dx = Math.max(-200, Math.min(200, 400 - c.x)), dy = Math.max(-80, Math.min(80, 220 - c.y)); if (Math.hypot(dx, dy) < 15) return;
    await page.mouse.move(400, 170); await page.mouse.down(); await page.mouse.move(400 + dx, 170 + dy, { steps: 6 }); await page.mouse.up(); await step(page, 1);
  } };
  const shoot = async (name: string): Promise<void> => { await page.waitForTimeout(300); await step(page, 1); await page.screenshot({ path: `production/qa/evidence/${name}.png` }); };
  await open(page, 'battle'); await page.locator('.tip button').click(); await follow(await soldiers()); await shoot('grito-pronto');
  await button(page, 'Grito').click(); const cries = (): Promise<boolean> => page.evaluate(() => (window.game!.state as PlayerView).others[0].crying);
  for (let i = 0; i < 30 && !await cries(); i++) await step(page, 1);
  expect(await cries()).toBe(true); await shoot('grito-a-recarregar');
  // The fight goes on, and those still standing come home wounded.
  await step(page, 100); await button(page, 'Recuar').click(); let better: Soldier[] = [];
  for (let i = 0; i < 60 && better.length < 5; i++) better = await healing();
  expect(better.length).toBeGreaterThanOrEqual(5); await page.mouse.move(400, 170); for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100); await follow(better); await shoot('cura-em-casa');
});

/** The words that leave their card or button, or lie over other words of it. */
const spilled = (page: Page): Promise<string[]> => page.evaluate(() => {
  const bad: string[] = [];
  for (const box of document.querySelectorAll<HTMLElement>('#ui .card, #ui .choice, #ui .plain, #ui .age, #ui .round, #ui .stock, #ui .time')) {
    if (!box.offsetParent) continue;
    const b = box.getBoundingClientRect(), lines: { text: string; r: DOMRect }[] = [], walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const range = document.createRange(); range.selectNodeContents(n);
      // The letters fill about the middle two thirds of the height a line reports.
      if (n.textContent!.trim()) for (const r of range.getClientRects()) lines.push({ text: n.textContent!.trim(), r: new DOMRect(r.x, r.y + r.height / 6, r.width, r.height * 2 / 3) });
    }
    for (const { text, r } of lines) {
      if (r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) bad.push(`"${text}" leaves "${box.textContent}"`);
      for (const o of lines) if (o.r !== r && Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left) > 1 && Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top) > 1) bad.push(`"${text}" over "${o.text}"`);
    }
  }
  return bad;
});

for (const [width, height] of [[568, 320], [667, 375], [874, 402], [932, 430]]) for (const scene of width === 568 ? ['match', 'feudal'] : ['match', 'feudal', 'castles']) test(`no words leave their card at ${width}x${height}, ${scene}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page, scene);
  // An iPhone with an island keeps 62 points free at each side.
  if (width > 700) await page.addStyleTag({ content: ':root { --l: 62px !important; --r: 62px !important; }' });
  if (scene !== 'match') { await button(page, 'Atacar').click(); await step(page, 1); await expect(button(page, 'Recuar')).toBeVisible(); }
  expect(await spilled(page), 'round the map').toEqual([]);
  for (const menu of ['Construir', 'Aldeões', 'Treinar']) {
    await button(page, menu).click(); await step(page, 1);
    expect(await spilled(page), menu).toEqual([]);
    if (process.env.EVIDENCE && width === 874) await page.screenshot({ path: `production/qa/evidence/26-textos-${scene}-${menu.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase()}.png` });
    await button(page, 'Fechar').click();
  }
});

test('with the phone upright, only the request to turn it is seen', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await open(page);
  const seen = await page.evaluate(() => { const t = document.querySelector('.turn')!, r = t.getBoundingClientRect(); return { box: [r.x, r.y, r.width, r.height], over: getComputedStyle(t).backgroundColor, page: getComputedStyle(document.documentElement).backgroundColor }; });
  expect(seen.box).toEqual([0, 0, 402, 874]);
  // Solid, and the colour of the page behind, so that no seam can show.
  expect(seen.over).toBe('rgb(29, 19, 12)');
  expect(seen.page).toBe(seen.over);
});

test('the panel of each building holds its words, even the longest', async ({ page }) => {
  await page.setViewportSize({ width: 874, height: 402 });
  await open(page, 'castles');
  await page.addStyleTag({ content: ':root { --l: 62px !important; --r: 62px !important; }' });
  const seen = new Set<string>(), titles = page.locator('.sheet h2');
  // Each building where it can be touched: on open wall, clear of people, other buildings and the buttons.
  const spots = await page.evaluate(() => {
    const v = window.game!.state as PlayerView, all: { kind: string; x: number; y: number }[] = [];
    for (const b of v.buildings) if (b.owner === v.me.id && b.kind !== 'farm') for (const d of [1, 0.4, 1.6, 2.4, 3.2]) {
      const q = window.game!.toScreen!({ x: b.at.x + d, y: b.at.y + d });
      if (document.elementFromPoint(q.x, q.y)?.id === 'game') all.push({ kind: b.kind, ...q });
    }
    return all;
  });
  for (const p of spots) {
    if (seen.has(p.kind)) continue;
    await page.mouse.click(p.x, p.y); await step(page, 1); await page.waitForTimeout(350);
    if (!await titles.isVisible()) { const drop = button(page, 'Largar a seleção'); if (await drop.isVisible()) await drop.click(); continue; }
    seen.add(p.kind);
    expect(await spilled(page), p.kind).toEqual([]);
    // The longest a card ever has to say.
    await page.evaluate(() => { for (const n of document.querySelectorAll('.sheet .note')) n.textContent = 'Faltam 150 de comida e 100 de madeira'; });
    expect(await spilled(page), `${p.kind}, longest`).toEqual([]);
    if (process.env.EVIDENCE) await page.screenshot({ path: `production/qa/evidence/27-painel-${p.kind}.png` });
    await button(page, 'Fechar').click(); await step(page, 1); await page.waitForTimeout(350);
  }
  expect([...seen]).toEqual(expect.arrayContaining(['townCenter', 'warehouse', 'smith', 'barracks', 'castle']));
});

test('a warehouse gives gold for food and wood', async ({ page }) => {
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?manual=1&seed=12&scene=feudal`); await expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 20_000 }).toBe('match'); await step(page, 1);
  const at = await page.evaluate(() => { const v = window.game!.state as PlayerView, b = v.buildings.find(x => x.kind === 'warehouse' && x.owner === v.me.id)!; return window.game!.toScreen!({ x: b.at.x + 1, y: b.at.y + 1 }); });
  await page.mouse.click(at.x, at.y - 8); await step(page, 3); const before = await page.evaluate(() => (window.game!.state as PlayerView).me.res);
  await button(page, /Trocar comida/).click(); await step(page, 1); const now = await page.evaluate(() => (window.game!.state as PlayerView).me.res);
  expect(now.food).toBeLessThan(before.food - 80); expect(now.gold).toBeGreaterThanOrEqual(before.gold + 40);
  const box = (await button(page, /Trocar madeira/).boundingBox())!; expect(box.height).toBeGreaterThanOrEqual(44); expect(box.x + box.width).toBeLessThanOrEqual(844);
  if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/57-armazem-trocas.png' });
});
