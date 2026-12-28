// From the first screen to the last, as a person on a phone goes through them.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PlayerView } from '../../src/sim/vision';

test.use({ viewport: { width: 844, height: 390 } });

/** Opens the game as somebody called Rita, or, unless `named`, as a phone that never had a name. */
async function open(page: Page, query = 'manual=1&seed=1', named = true): Promise<string[]> {
  if (named) await page.addInitScript(() => { if (!localStorage.getItem('tres-eras.alcunha')) localStorage.setItem('tres-eras.alcunha', 'Rita'); localStorage.setItem('tres-eras.alcunha-escolhida', '1'); });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`);
  await expect.poll(() => page.evaluate(() => typeof window.game?.step), { timeout: 20_000 }).toBe('function');
  return errors;
}
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k), n);
const inMatch = (page: Page) => expect.poll(() => page.evaluate(() => window.game!.scene), { timeout: 20_000 }).toBe('match');
/** A page opened anew in the middle of a match finds its way back to it by itself. */
const back = (page: Page) => expect.poll(() => page.evaluate(() => window.game?.scene), { timeout: 25_000 }).toBe('match');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const scene = (page: Page): Promise<string> => page.evaluate(() => window.game!.scene);
/** Lets the search run its course; it may take up to twenty seconds of the game's clock. */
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

test('with no server the table says there is no line, and there is nothing to leave', async ({ page }) => {
  const errors = await open(page);
  await button(page, 'Classificação').click(); const table = page.getByRole('dialog', { name: 'Classificação' });
  await expect(table.getByText('Sem ligação. A classificação aparece quando voltares a ter internet.')).toBeVisible(); await expect(table.locator('li')).toHaveCount(0);
  await button(page, 'Fechar').click(); await expect(table).toBeHidden();
  await button(page, /^Perfil/).click(); await expect(button(page, 'Fechar')).toBeVisible(); await expect(button(page, 'Sair da classificação')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Jogar asks for a name first even with no line to a server, and then goes on by itself', async ({ page }) => {
  const errors = await open(page, 'manual=1&seed=1', false); await button(page, 'Jogar').click();
  const box = page.getByRole('textbox', { name: 'A tua alcunha' }); await expect(box).toBeVisible(); await step(page, 200); expect(await scene(page)).toBe('home');
  await box.fill('Rita'); await page.keyboard.press('Enter'); await meet(page); expect(errors).toEqual([]);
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
  await expect(page.getByRole('heading', { name: 'Derrota' })).toBeVisible(); await expect(page.getByText('Sem ligação: os teus pontos de liga não mudaram')).toBeVisible();
  for (const row of ['Pontos', 'Recursos recolhidos', 'Tropas treinadas', 'Inimigos derrotados', 'Edifícios construídos']) await expect(page.getByRole('rowheader', { name: row })).toBeVisible();
  if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/etapa1-fim.png' });
  await button(page, 'Outro adversário').click(); await meet(page);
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
  await button(page, 'Fechar').last().click(); await button(page, 'Outro adversário').click(); await meet(page); // the renderer still draws the map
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
  await button(page, 'Outro adversário').click();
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

test('the first match is guided, one thing at a time, and only the first', async ({ page }) => {
  await open(page); await play(page); const tip = page.locator('.tip');
  await expect(tip).toContainText('Passo 1 de 8'); await expect(page.locator('.hud')).toHaveAttribute('data-hint', 'villager'); await page.screenshot({ path: 'production/qa/evidence/30-guia.png' });
  await button(page, 'Aldeões').click(); await page.locator('.card[data-kind=villager]').click(); await step(page, 2);
  await expect(tip).toContainText('Passo 2 de 8'); await expect(page.locator('.hud')).toHaveAttribute('data-hint', 'house');
  await button(page, 'Fechar').click(); await button(page, 'Saltar a explicação').click(); await step(page, 2); await expect(tip).toBeHidden(); await expect(page.locator('.hud')).not.toHaveAttribute('data-hint', /./);
  await page.reload(); await back(page); await expect(tip).toBeHidden(); await giveUp(page); await button(page, 'Outro adversário').click(); await meet(page); await expect(tip).toBeHidden(); await expect(page.locator('.aims li')).toHaveCount(3); await page.screenshot({ path: 'production/qa/evidence/31-desafios.png' });
  await step(page, 100); await expect(page.locator('.aims')).toBeHidden(); await button(page, 'Menu').click(); await expect(page.locator('dialog .aim-list li')).toHaveCount(3);
});

test('a page opened anew in the middle of a cry shows its countdown from the first picture', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tres-eras.dicas', 'vistas'));
  await open(page); await play(page); const cry = page.locator('.cry'), words = cry.locator('span:not(.icon)');
  await button(page, 'Construir').click(); await page.locator('.card[data-kind=barracks]').click(); await step(page, 1); await button(page, 'Construir aqui').click();
  const army = (): Promise<number> => page.evaluate(() => { const v = window.game!.state as PlayerView; return v.units.filter(u => u.owner === v.me.id && u.kind !== 'villager').length; });
  const ready = (): Promise<boolean> => page.evaluate(() => { const v = window.game!.state as PlayerView; return v.buildings.some(b => b.owner === v.me.id && b.kind === 'barracks' && b.progress >= 1); });
  for (let i = 0; i < 60 && !await ready(); i++) await step(page, 20);
  await button(page, 'Treinar').click(); await page.locator('.card[data-kind=spearman]').click(); await button(page, 'Fechar').click();
  for (let i = 0; i < 20 && !await army(); i++) await step(page, 20);
  await cry.click(); await step(page, 30); await expect(words).toHaveText('57');
  await page.reload(); await back(page); // before any step
  await expect(cry).toHaveClass(/\bwaiting\b/); await expect(words).toHaveText('57'); expect(await page.evaluate(() => (window.game!.state as PlayerView).me.cry.left)).toBeCloseTo(5);
});

const giveUp = async (page: Page): Promise<void> => { await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').click(); await step(page, 40); };
test('what is said shows with the name of who plays, the button rests, and all of it ends with the match', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('tres-eras.alcunha', 'Rita'); localStorage.setItem('tres-eras.dicas', 'vistas'); });
  const errors = await open(page), talk = button(page, 'Mensagens'); await play(page);
  await talk.click(); await expect(page.locator('.talk .choice')).toHaveText(['Boa sorte!', 'Boa jogada!', 'Vou atacar‑te!', 'Trégua?', 'Bom jogo!']);
  await button(page, 'Boa sorte!').click(); const said = Date.now(); await expect(page.locator('.heard .word')).toHaveText(['RitaBoa sorte!']); await expect(talk).toBeDisabled(); await step(page, 1);
  if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/59-chat-jogar.png' });
  await expect(talk).toBeEnabled({ timeout: 4000 }); expect(Date.now() - said).toBeGreaterThan(1500); // data/online.json: speak
  // An answer may come or not: what the player said goes in its time all the same.
  await step(page, 60); await expect(page.locator('.heard .word').filter({ hasText: 'Boa sorte!' }).filter({ hasText: 'Rita' })).toHaveCount(0);
  await talk.click(); const faces = page.locator('.faces .choice'); await expect(faces).toHaveCount(8); for (const b of await faces.all()) { const r = (await b.boundingBox())!; expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44); }
  await button(page, 'A rir').click(); await expect(page.locator('.heard .word.felt').filter({ hasText: 'Rita' }).getByRole('img', { name: 'A rir' })).toBeVisible(); await expect(talk).toBeEnabled({ timeout: 4000 });
  await page.reload(); await back(page); await expect(talk).toBeVisible();
  await talk.click(); await button(page, 'Menu').click(); await button(page, 'Desistir').click(); await button(page, 'Desistir').click(); await step(page, 5);
  expect(await scene(page)).toBe('match'); await expect(talk).toBeHidden(); await expect(page.locator('.sheet')).toBeHidden(); expect(errors).toEqual([]);
});
test('a rematch is one touch away, against the same opponent', async ({ page }) => {
  await open(page); const who = await play(page), first = await trees(page); await giveUp(page);
  const again = page.locator('.end-buttons .primary'); await expect(again).toHaveText(/Desforra|Aceitar/); await again.click(); await expect(again).toHaveText(`À espera de ${who}`);
  for (let i = 0; i < 8 && await scene(page) !== 'match'; i++) await step(page, 10);
  await inMatch(page); expect(await trees(page)).not.toBe(first); await giveUp(page); await expect(page.getByRole('columnheader', { name: who })).toBeVisible();
});

test('a match counts for the profile, and levels open looks', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('tres-eras.perfil')) localStorage.setItem('tres-eras.perfil', JSON.stringify({ xp: 99, played: 1, won: 1, best: 50 })); });
  await open(page); await play(page); await step(page, 1300); await giveUp(page);
  await expect(page.locator('.gain')).toContainText('Aldeia, nível 2'); await expect(page.getByText('O teu povo cresceu: Aldeia!')).toBeVisible(); await page.screenshot({ path: 'production/qa/evidence/32-fim-nivel.png' });
  await page.getByRole('button', { name: /^Desafios/ }).click(); await expect(page.locator('.feats')).toContainText('Roxo'); await page.screenshot({ path: 'production/qa/evidence/33-fim-desafios.png' });
  await button(page, 'Início').click(); await button(page, /^Perfil/).click(); await expect(page.locator('.profile dd').first()).toHaveText('2');
  await button(page, /^Laranja/).dispatchEvent('click'); await expect(button(page, /^Laranja/)).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Roxo').click(); await expect(button(page, 'Roxo')).toHaveAttribute('aria-pressed', 'true'); await page.screenshot({ path: 'production/qa/evidence/34-perfil.png' });
  await page.locator('.profile > .close').click(); await play(page); expect(await page.locator('.hud').evaluate(e => (e as HTMLElement).style.getPropertyValue('--mine'))).toBe('#a45bff'); await page.screenshot({ path: 'production/qa/evidence/35-roxo.png' });
});

test('a civilization is chosen once, kept, and brings its own soldier', async ({ page }) => {
  await open(page); await button(page, /^Civilização: Lusos/).click(); await page.getByRole('button', { name: /^Nórdicos/ }).click(); await expect(button(page, /^Civilização: Nórdicos/)).toBeVisible();
  await page.reload(); await expect.poll(() => page.evaluate(() => typeof window.game?.step)).toBe('function'); await expect(button(page, /^Civilização: Nórdicos/)).toBeVisible();
  await play(page); await button(page, 'Treinar').click(); await expect(page.locator('.card .name')).toHaveText(['Berserker', 'Arqueiro', 'Cavaleiro', 'Aríete', 'Catapulta']);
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
  await button(page, 'Construir').click(); await button(page, /^Quinta/).click(); await step(page, 1); await button(page, 'Construir aqui').click(); await step(page, 5);
  expect((await heard()).played).toBe(before);
});

/** Counts the sounds taken from the recordings, which are the only ones cut out of a long file. */
async function countRecorded(page: Page, broken: boolean): Promise<() => Promise<{ recorded: number; played: number }>> {
  await page.addInitScript(broken => {
    const w = window as unknown as { recorded: number; played: number }; w.recorded = 0; w.played = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: [number?, number?, number?]) { w.played++; if ((this.buffer?.duration ?? 0) > 10) w.recorded++; return start.apply(this, a); };
    if (broken) BaseAudioContext.prototype.decodeAudioData = () => Promise.reject(new Error('cannot read this'));
  }, broken);
  return () => page.evaluate(() => { const w = window as unknown as { recorded: number; played: number }; return { recorded: w.recorded, played: w.played }; });
}
test('the music is played by recorded instruments', async ({ page }) => {
  const heard = await countRecorded(page, false); await open(page); await play(page);
  await expect.poll(async () => { await step(page, 5); return (await heard()).recorded; }, { timeout: 20_000 }).toBeGreaterThan(3);
});
test('a phone that cannot read the recordings still hears the game', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const heard = await countRecorded(page, true); await open(page); await play(page);
  await expect.poll(async () => { await step(page, 5); return (await heard()).played; }, { timeout: 20_000 }).toBeGreaterThan(3);
  expect((await heard()).recorded).toBe(0); expect(errors).toEqual([]);
});

test('a page opened anew goes back to the same match, against the same opponent', async ({ page }) => {
  const errors = await open(page, 'manual=1&seed=3'); await play(page);
  await button(page, 'Aldeões').click(); await button(page, /^Aldeão/).click(); await button(page, 'Fechar').click(); await step(page, 300);
  const read = () => page.evaluate(() => { const v = window.game!.state as PlayerView; return { tick: v.tick, res: v.me.res, me: v.me.id, civs: v.others.map(o => o.civ), units: v.units.map(u => [u.id, u.pos]) }; });
  const before = await read(), aims = async () => { await button(page, 'Menu').click(); const t = await page.locator('dialog[open] .aim-list li').allTextContents(); await button(page, 'Continuar').click(); return t; }, wanted = await aims();
  await page.reload(); await back(page);
  expect(await read()).toEqual(before); expect(await aims()).toEqual(wanted);
  // Once it is over there is nothing to go back to.
  await giveUp(page); await step(page, 40); await expect(page.getByRole('heading', { name: 'Derrota' })).toBeVisible();
  await page.reload(); await expect(button(page, 'Jogar')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the view goes to the Town Centre whose fall ends the match, before the last screen', async ({ page }) => {
  const errors = await open(page, 'manual=1&seed=12&scene=lastblow'); await inMatch(page); await step(page, 1);
  const where = () => page.evaluate(() => window.game!.camera!), foe = await page.evaluate(() => (window.game!.state as PlayerView).others[0].base), far = (p: { x: number; y: number }) => Math.hypot(p.x - foe.x, p.y - foe.y);
  expect(far(await where())).toBeGreaterThan(20);
  for (let i = 0; i < 60 && !await page.evaluate(() => !!(window.game!.state as PlayerView).result); i++) await step(page, 1);
  for (let i = 0; i < 24; i++) await step(page, 1);
  expect(far(await where())).toBeLessThan(3); await expect(page.locator('.end')).toBeHidden(); if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/55-queda-final.png' });
  await step(page, 20); await expect(page.getByRole('heading', { name: 'Vitória' })).toBeVisible(); if (process.env.EVIDENCE) await page.screenshot({ path: 'production/qa/evidence/56-fim-povo.png' }); expect(errors).toEqual([]);
});
for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) test(`messages begin after the aims of the match, whole and never behind them, at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await page.addInitScript(() => { localStorage.setItem('tres-eras.dicas', 'vistas'); });
  await open(page); await play(page); const aims = page.locator('.aims'), talk = button(page, 'Mensagens'); await expect(aims).toBeVisible();
  for (const what of ['A rir', 'Boa sorte!', 'Zangado']) { await talk.click(); await button(page, what).click(); await expect(talk).toBeEnabled({ timeout: 4000 }); }
  const card = (await aims.boundingBox())!, list = (await page.locator('.heard').boundingBox())!, build = (await button(page, 'Construir').boundingBox())!;
  expect(list.y).toBeGreaterThanOrEqual(card.y + card.height + 6); expect(list.y + list.height).toBeLessThan(build.y); expect((list.height + 4) % 32).toBeCloseTo(0, 0); expect(list.height).toBeGreaterThanOrEqual(28);
  const last = (await page.locator('.heard .word').last().boundingBox())!; expect(last.y).toBeGreaterThanOrEqual(list.y - 0.5); expect(last.y + last.height).toBeLessThanOrEqual(list.y + list.height + 0.5);
  await step(page, 200); await expect(aims).toBeHidden(); await expect.poll(async () => page.evaluate(() => document.querySelector('.heard')!.getBoundingClientRect().top)).toBeLessThan(card.y + 10);
});
test('messages stay in a small list under the stock, and go', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await page.addInitScript(() => { localStorage.setItem('tres-eras.dicas', 'vistas'); });
  await open(page); await play(page); await step(page, 200); const talk = button(page, 'Mensagens');
  // However much is said, it stays in a small list on the left, under the stock, with the newest in sight; and it goes.
  const list = page.locator('.heard'), mine = list.locator('.word').filter({ hasText: 'Rita' });
  for (const what of ['Zangado', 'Aplauso', 'Contente', 'Triste', 'Bom jogo!']) { await talk.click(); await button(page, what).click(); await expect(talk).toBeEnabled({ timeout: 4000 }); }
  await expect(mine).toHaveCount(5); await expect(mine.last()).toHaveText('RitaBom jogo!'); await expect(mine.last()).toBeInViewport(); await expect(list).toHaveClass(/\bmore\b/);
  const box = (await list.boundingBox())!, stock = (await page.locator('.stock').boundingBox())!; expect(box.height).toBeLessThanOrEqual(127); expect(Math.abs(box.x - stock.x)).toBeLessThan(1); expect(box.y).toBeGreaterThan(stock.y + stock.height);
  await step(page, 61); await expect(mine).toHaveCount(0);
});
