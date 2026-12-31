// People on their own phones, against the real server: rooms, matches, and lost connections.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import { leagueOf } from '../../server/rating';
import { PROTOCOL, type ToPage, type ToServer } from '../../src/net/protocol';
import type { PlayerView } from '../../src/sim/vision';
import { type Firebase, imitateFirebase } from './pass';

// Up to four pages draw at once: too much for a processor alone, so these use the graphics card where there is one.
test.use({ viewport: { width: 844, height: 390 }, launchOptions: { ...(process.env.PAGE_SHOT_BROWSER ? { executablePath: process.env.PAGE_SHOT_BROWSER } : { channel: 'chrome' }), args: ['--enable-gpu', '--ignore-gpu-blocklist'] } });
const SHOTS = 'production/qa/evidence';
let server: ChildProcess, home = '', firebase: Firebase;
type Account = ReturnType<Firebase['add']>;
test.beforeAll(async ({}, info) => {
  const port = 18080 + info.workerIndex; home = `http://localhost:${port}/`; firebase = await imitateFirebase();
  server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), ROOT: 'dist', PASS_KEYS: firebase.keys } });
  await new Promise<void>((done, fail) => { server.stdout!.on('data', d => { if (String(d).includes('Três Eras em')) done(); }); server.on('exit', () => fail(new Error('the server did not start'))); });
  server.stderr!.on('data', d => { if (String(d).includes('refused')) errors.push(String(d)); });
});
test.afterAll(() => { server.kill(); firebase.close(); });
let accounts = 0;
/** An account of their own, new. */
const account = (): Account => firebase.add(`jogador${++accounts}@exemplo.pt`);

const errors: string[] = [];
test.beforeEach(() => { errors.length = 0; });
// Every phone is put away after its test: left on, they fill the places one address has on the server, and the next are turned away.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map(c => c.close())); expect(errors).toEqual([]); });
/** One person with a phone of their own; unless `chosen`, their name is one the game made up long ago, or none at all when ''. `who`: the account they are signed in with. */
async function phone(browser: Browser, name: string, at = '', chosen = true, who?: Account): Promise<Page> {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 } });
  await firebase.serve(c, who); await c.addInitScript(([n, chosen]) => { if (n && !localStorage.getItem('tres-eras.alcunha')) localStorage.setItem('tres-eras.alcunha', n); if (chosen) localStorage.setItem('tres-eras.alcunha-escolhida', '1'); localStorage.setItem('tres-eras.dicas', 'vistas'); }, [name, chosen] as const);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  await p.goto(home + at); return p;
}
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const scene = (p: Page): Promise<string> => p.evaluate(() => window.game!.scene);
const view = (p: Page): Promise<{ tick: number; me: number; alive: boolean; units: number; size: number; result: PlayerView['result']; others: number }> => p.evaluate(() => { const v = window.game!.state as PlayerView; return { tick: v.tick, me: v.me.id, alive: v.me.alive, units: v.units.filter(u => u.owner === v.me.id).length, size: v.size, result: v.result, others: v.others.length }; });
const inMatch = async (...all: Page[]): Promise<void> => { for (const p of all) { await expect.poll(() => scene(p), { timeout: 40_000 }).toBe('match'); await expect.poll(async () => (await view(p)).tick, { timeout: 40_000 }).toBeGreaterThan(3); } };
/** Somebody who has played before: one match, given up at once without a page. */
async function played(name: string): Promise<Account> {
  const who = account(), token = randomBytes(16).toString('hex'), line = new WebSocket(`${home.replace('http', 'ws')}jogo`, { origin: home.slice(0, -1) }), say = (m: ToServer): void => line.send(JSON.stringify(m));
  await new Promise<void>((done, fail) => {
    line.on('error', fail); line.on('open', () => say({ t: 'hi', v: PROTOCOL, token, name, pass: firebase.pass(who), then: { t: 'find' } }));
    line.on('message', raw => { const m = JSON.parse(String(raw)) as ToPage; if (m.t === 'go') say({ t: 'leave' }); else if (m.t === 'out') done(); });
  });
  line.close(); return who;
}
/** Rita and Bruno, who have both played before. */
async function regulars(browser: Browser): Promise<[Page, Page]> { return Promise.all([phone(browser, 'Rita', '', true, await played('Rita')), phone(browser, 'Bruno', '', true, await played('Bruno'))]); }
/** Two people press Jogar together. */
async function strangers(a: Page, b: Page): Promise<void> { await Promise.all([a, b].map(p => button(p, 'Jogar').click())); }
/** Seconds from now until this page shows who was found. */
async function found(p: Page): Promise<number> { const from = Date.now(); await expect(p.locator('.versus .theirs')).toHaveText(/./, { timeout: 20_000 }); return (Date.now() - from) / 1000; }
const league = (p: Page) => p.evaluate(() => { const { online, rank, lastRated } = window.game!; return { online, rank, lastRated }; });
/** All that is wrong with how the last screen sits on a phone of this size: what scrolls, is cut off, touches an edge or is too small to touch. */
async function spills(p: Page, width: number, height: number): Promise<string[]> {
  await p.setViewportSize({ width, height });
  return p.locator('.end-box').evaluate(box => {
    const bad: string[] = [], b = box.getBoundingClientRect(), name = (e: Element) => `${e.tagName} ${e.className} ${e.textContent!.slice(0, 30)}`;
    if (b.left < 0 || b.top < 4 || b.right > innerWidth || b.bottom > innerHeight - 4) bad.push(`the box: ${b.left} ${b.top} ${b.right} ${b.bottom}`);
    if (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth) bad.push(`it scrolls: ${box.scrollWidth} by ${box.scrollHeight}`);
    for (const e of box.querySelectorAll('h1, p, small, b, strong, button, table, th, td, .league, .gain')) {
      const r = e.getBoundingClientRect(); if (!r.width) continue;
      if (r.left < b.left || r.right > b.right || r.top < b.top || r.bottom > b.bottom) bad.push(`outside: ${name(e)}`);
      if (e.tagName === 'BUTTON' && (r.width < 44 || r.height < 44)) bad.push(`small: ${name(e)} ${r.width} by ${r.height}`);
      // A long name may end in dots.
      if (e.matches('button, h1, p, small, td, tbody th') && [e, ...e.querySelectorAll('span:not(.icon)')].some(x => x.scrollWidth > x.clientWidth + 1)) bad.push(`words cut: ${name(e)}`);
    }
    return bad;
  });
}
const fits = async (p: Page): Promise<void> => { for (const [w, h] of [[568, 320], [667, 375], [720, 405], [740, 420], [896, 414], [915, 412], [932, 430], [844, 390]]) expect(await spills(p, w, h), `${w} by ${h}`).toEqual([]); };
async function party(browser: Browser, names: string[]): Promise<Page[]> {
  const host = await phone(browser, names[0]); await button(host, 'Partida com amigos').click();
  const code = host.locator('output.code'); await expect(code).toHaveText(/^[A-Z]{4}$/, { timeout: 15_000 });
  return [host, ...await Promise.all(names.slice(1).map(async n => phone(browser, n, `?sala=${await code.textContent()}`)))];
}
/** Opens the card of the match just ended and keeps the file it gives. */
async function saveCard(p: Page, as: string): Promise<void> {
  await button(p, 'Cartão para partilhar').click(); await expect(p.getByRole('img', { name: /Cartão da partida/ })).toBeVisible({ timeout: 15_000 });
  const got = p.waitForEvent('download'); await p.getByRole('link', { name: 'Descarregar' }).click(); const d = await got; expect(d.suggestedFilename()).toBe('tres-eras.png'); await d.saveAs(`${SHOTS}/${as}`);
  await button(p, 'Fechar').last().click(); await expect(p.locator('dialog[open]')).toHaveCount(0);
}
const seats = (p: Page) => p.locator('.seat-words b');
async function giveUp(p: Page): Promise<void> { await button(p, 'Menu').click(); await button(p, 'Desistir').first().click(); await button(p, 'Desistir').last().click(); }

test('four friends meet by the link, play everyone against everyone, and go back to the room', async ({ browser }) => {
  test.setTimeout(150_000);
  const all = await party(browser, ['Rita', 'Bruno', 'Zé Pedro', 'Marta_77']), [a, b, c, d] = all;
  await expect(seats(a)).toHaveText(['Rita', 'Bruno', 'Zé Pedro', 'Marta_77'].sort(() => 0), { timeout: 20_000 }).catch(async () => expect((await seats(a).allTextContents()).sort()).toEqual(['Bruno', 'Marta_77', 'Rita', 'Zé Pedro']));
  expect(b.url()).not.toContain('sala');
  await button(c, 'Civilização').click(); await c.getByRole('button', { name: /^Mouros/ }).click(); await expect(a.locator('.seat-words').filter({ hasText: 'Mouros' })).toHaveCount(1); await expect(c.locator('dialog[open]')).toHaveCount(0);
  await button(b, 'Pronto').click(); await expect(a.locator('.is-ready')).toHaveCount(1); await a.screenshot({ path: `${SHOTS}/18-sala.png` });
  for (const p of [a, c, d]) await button(p, 'Pronto').click();
  await expect(a.getByText(/Começa em/)).toBeVisible(); await inMatch(...all);
  expect(new Set((await Promise.all(all.map(view))).map(v => v.me)).size).toBe(4); expect(await view(a)).toMatchObject({ size: 104, others: 3, units: 5 });
  await expect(a.locator('.who > span')).toHaveCount(4); await a.waitForTimeout(500); await a.screenshot({ path: `${SHOTS}/19-quatro-jogadores.png` });
  // An order is seen at once by whoever gives it.
  await button(b, 'Treinar').click().catch(() => {}); await b.keyboard.press('Escape');
  await giveUp(d); await expect(d.getByText('A tua vila caiu')).toBeVisible(); await button(d, 'Ficar a ver').click(); await expect(d.getByText('Estás a assistir')).toBeVisible(); await expect(d.locator('.bottom')).toBeHidden(); expect((await view(a)).result).toBeNull();
  await button(d, 'Menu').click(); await expect(d.locator('dialog[open]').getByRole('button', { name: 'Sair' })).toBeVisible(); await expect(d.locator('dialog[open]').getByRole('button', { name: 'Desistir' })).toHaveCount(0); await button(d, 'Continuar').click();
  await giveUp(c); await expect(c.getByText('A tua vila caiu')).toBeVisible(); await giveUp(b);
  for (const p of all) await expect(p.locator('.end h1')).toBeVisible({ timeout: 15_000 });
  await expect(a.locator('.end h1')).toHaveText('Vitória'); await expect(b.locator('.end h1')).toHaveText('Derrota'); await expect(a.locator('.end tbody tr')).toHaveCount(8); await expect(a.locator('.end thead th')).toHaveCount(4); await expect(a.locator('.end thead th').first()).toHaveText('Rita'); await a.screenshot({ path: `${SHOTS}/20-fim-quatro.png` });
  // A match among friends has no line about the league, and fits however high the figures run.
  await expect(a.locator('.end .league')).toBeHidden();
  const figures = await a.locator('.end td').allTextContents(); await a.locator('.end tbody td').evaluateAll(all => { for (const td of all) td.textContent = (88_888).toLocaleString('pt-PT'); }); await fits(a);
  await a.locator('.end td').evaluateAll((all, was) => all.forEach((td, i) => { td.textContent = was[i]; }), figures);
  await saveCard(a, '25-cartao-quatro.png');
  await button(a, 'Desforra').click(); await expect(seats(a)).toHaveCount(4); await button(c, 'Desforra').click(); await expect(a.locator('.is-ready')).toHaveCount(2);
  await button(d, 'Início').click(); await expect(seats(a)).toHaveCount(3);
});

test('a match counts for whoever falls and leaves before its end', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b, c] = await party(browser, ['Rita', 'Bruno', 'Marta_77']); await expect(seats(a)).toHaveCount(3); for (const p of [a, b, c]) await button(p, 'Pronto').click(); await inMatch(a, b, c);
  await giveUp(c); await c.locator('dialog[open]').getByRole('button', { name: 'Sair', exact: true }).click(); await expect.poll(() => scene(c)).toBe('home');
  expect(await c.evaluate(() => (JSON.parse(localStorage.getItem('tres-eras.perfil') ?? '{}') as { played?: number }).played)).toBe(1); expect((await view(a)).result).toBeNull();
});

test('two friends side by side in teams, and one gives up', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await party(browser, ['Rita', 'Bruno']); await expect(seats(a)).toHaveCount(2);
  await expect(button(b, 'Equipas')).toBeDisabled(); await button(a, 'Equipas').click(); await expect(b.locator('.team')).toHaveCount(2); await expect(seats(b)).toHaveText(['Rita', 'Bruno', 'Computador 1', 'Computador 2']);
  await expect(a.locator('.team')).toHaveCount(2); await a.screenshot({ path: `${SHOTS}/21-sala-equipas.png` });
  await button(a, 'Pronto').click(); await button(b, 'Pronto').click(); await inMatch(a, b);
  const shared = await a.evaluate(() => { const v = window.game!.state as PlayerView; return v.units.some(u => u.owner === 1) && !v.units.some(u => u.owner > 1); }); expect(shared).toBe(true);
  await button(b, 'Mensagens').click(); await button(b, 'Ajuda!').click(); await expect(button(b, 'Mensagens')).toBeDisabled(); await expect(button(b, 'Mensagens')).toBeEnabled({ timeout: 4000 }); await expect(a.locator('.heard')).toContainText('BrunoAjuda!'); for (const p of [a, b]) await expect(p.locator('.heard button.word')).toHaveCount(1); // with the place, for both
  await a.screenshot({ path: `${SHOTS}/36-mensagem.png` });
  await button(a, 'Mensagens').click(); for (const w of [844, 667]) { await a.setViewportSize({ width: w, height: 375 }); await expect(button(a, 'Bom jogo!')).toBeInViewport({ ratio: 1 }); } await a.setViewportSize({ width: 844, height: 390 }); await a.waitForTimeout(600); await a.screenshot({ path: `${SHOTS}/37-mensagens.png` }); await button(a, 'Fechar').first().click();
  await giveUp(b); await expect(b.getByText('Desististe da partida')).toBeVisible(); await button(b, 'Voltar à sala').click(); await expect(b.getByText(/ainda decorre/)).toBeVisible();
  const before = (await view(a)).tick; await expect.poll(async () => (await view(a)).tick).toBeGreaterThan(before + 5); expect((await view(a)).result).toBeNull();
});

test('a lost connection finds its way back, and so does a page opened anew', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await party(browser, ['Rita', 'Bruno']); await button(a, 'Pronto').click(); await button(b, 'Pronto').click(); await inMatch(a, b);
  await b.reload(); await inMatch(b); expect((await view(b)).me).toBe(1); expect((await view(b)).units).toBeGreaterThan(3);
  const at = (await view(b)).tick; await expect.poll(async () => (await view(b)).tick).toBeGreaterThan(at + 5);
});

/** Lets a test cut this page's line to the server and give it back. */
async function wired(p: Page): Promise<{ cut(): void; mend(): void }> {
  let down = false; const lines = new Set<{ close(): Promise<void> }>();
  await p.routeWebSocket(/\/jogo$/, ws => { if (down) { void ws.close(); return; } ws.connectToServer(); lines.add(ws); });
  return { cut() { down = true; for (const l of lines) void l.close(); lines.clear(); }, mend() { down = false; } };
}
test('a match that ends while a friend is away leaves them in the room, not in a frozen match', async ({ browser }) => {
  test.setTimeout(90_000);
  const a = await phone(browser, 'Rita'), b = await phone(browser, 'Bruno'), line = await wired(b); await button(a, 'Partida com amigos').click(); const code = await a.locator('output.code').textContent({ timeout: 15_000 });
  await b.goto(`${home}?sala=${code}`); await expect(seats(a)).toHaveCount(2, { timeout: 15_000 }); await button(a, 'Pronto').click(); await button(b, 'Pronto').click(); await inMatch(a, b);
  line.cut(); await expect(b.getByText(/Sem ligação/)).toBeVisible(); await giveUp(a); await expect(a.locator('.end h1')).toBeVisible({ timeout: 15_000 }); line.mend();
  await expect(b.getByText(/A partida acabou enquanto/)).toBeVisible({ timeout: 15_000 }); await button(b, 'Está bem').click(); await expect(b.locator('output.code')).toHaveText(code!); await expect(button(b, 'Pronto')).toBeEnabled();
});

test('a short break in the line does not stop the match', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await regulars(browser), line = await wired(b); await b.goto(home); await strangers(a, b); await inMatch(a, b);
  line.cut(); await expect(b.getByText(/Sem ligação/)).toBeVisible();
  await button(b, 'Mensagens').click(); await button(b, 'Boa sorte!').click(); await expect(button(b, 'Mensagens')).toBeDisabled(); await expect(b.locator('.heard .word')).toHaveCount(0); // nobody would get it
  line.mend(); await expect(b.getByText(/Sem ligação/)).toBeHidden({ timeout: 15_000 }); for (const p of [a, b]) await expect(p.locator('.heard .word')).toHaveCount(0);
  const gap = async (): Promise<number> => Math.abs((await view(a)).tick - (await view(b)).tick); await expect.poll(gap).toBeLessThan(8);
});

test('what a player says shows at once, before the server answers, and only once', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await regulars(browser), held: (() => void)[] = [];
  // The server's word on what was said waits here until it is let through.
  await a.routeWebSocket(/\/jogo$/, ws => { const far = ws.connectToServer(); far.onMessage(m => { if (String(m).includes('"said"')) held.push(() => ws.send(m)); else ws.send(m); }); });
  await a.goto(home); await strangers(a, b); await inMatch(a, b);
  await button(a, 'Mensagens').click(); await button(a, 'Boa sorte!').click(); await expect(a.locator('.heard .word')).toHaveText(['RitaBoa sorte!'], { timeout: 1500 });
  await expect(b.locator('.heard .word')).toHaveText(['RitaBoa sorte!']); await expect.poll(() => held.length).toBe(1);
  held[0](); await a.waitForTimeout(400); await expect(a.locator('.heard .word')).toHaveText(['RitaBoa sorte!'], { timeout: 1 }); await expect(b.locator('.heard .word')).toHaveCount(1);
  // What the other says still comes by the server.
  await button(b, 'Mensagens').click(); await button(b, 'Bom jogo!').click(); await expect.poll(() => held.length).toBe(2); held[1](); await expect(a.locator('.heard')).toContainText('BrunoBom jogo!');
});

test('an order shows its effect at once, and stays', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await party(browser, ['Rita', 'Bruno']); await button(a, 'Pronto').click(); await button(b, 'Pronto').click(); await inMatch(a, b);
  await button(a, 'Treinar').click(); const food = (): Promise<number> => a.evaluate(() => (window.game!.state as PlayerView).me.res.food), queue = (): Promise<number> => a.evaluate(() => { const v = window.game!.state as PlayerView; return v.buildings.filter(x => x.owner === v.me.id).reduce((n, x) => n + x.queue.length, 0); });
  await a.keyboard.press('Escape'); await button(a, 'Fechar').click().catch(() => {}); await button(a, 'Aldeões').click(); const had = await food(); await a.locator('.sheet .card').first().click(); expect(await queue()).toBe(1); expect(await food()).toBeLessThan(had);
  await a.waitForTimeout(700); expect(await queue()).toBe(1);
});

test('Jogar brings two people together when both are looking, even in the first match of each', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await Promise.all(['Rita', 'Bruno'].map(n => phone(browser, n))); for (const p of [a, b]) await expect(button(p, 'Classificação')).toBeVisible(); await strangers(a, b);
  for (const s of await Promise.all([a, b].map(found))) { expect(s).toBeGreaterThanOrEqual(9.5); expect(s).toBeLessThan(20); } // no sooner than the computer would be found
  await expect(a.locator('.versus .theirs')).toHaveText('Bruno'); await expect(b.locator('.versus .theirs')).toHaveText('Rita'); await inMatch(a, b);
  await giveUp(a); await expect(b.locator('.end h1')).toHaveText('Vitória', { timeout: 15_000 }); await expect(button(b, 'Desforra')).toBeVisible();
});

test('two strangers can have a rematch, and are told when the other is gone', async ({ browser }) => {
  test.setTimeout(120_000);
  const [a, b] = await regulars(browser); await strangers(a, b); await inMatch(a, b);
  for (const p of [a, b]) await expect(button(p, 'Mensagens')).toBeVisible();
  await button(a, 'Mensagens').click(); for (const plan of ['Ajuda!', 'Ataca aqui!', 'Vou a caminho']) await expect(button(a, plan)).toHaveCount(0);
  await button(a, 'Boa sorte!').click(); for (const p of [a, b]) await expect(p.locator('.heard')).toContainText('RitaBoa sorte!'); await expect(button(a, 'Mensagens')).toBeDisabled(); await expect(button(a, 'Mensagens')).toBeEnabled({ timeout: 4000 });
  await giveUp(a); for (const p of [a, b]) await expect(p.locator('.end h1')).toBeVisible({ timeout: 15_000 });
  for (const p of [a, b]) expect((await league(p)).lastRated).not.toBeNull();
  await button(a, 'Desforra').click(); await expect(b.getByText('Rita quer a desforra')).toBeVisible(); await button(b, 'Aceitar desforra').click(); await inMatch(a, b); for (const p of [a, b]) expect(await league(p)).toMatchObject({ online: true, lastRated: null }); expect((await view(b)).result).toBeNull(); for (const p of [a, b]) await expect(button(p, 'Mensagens')).toBeVisible();
  await giveUp(b); for (const p of [a, b]) await expect(p.locator('.end h1')).toBeVisible({ timeout: 15_000 });
  await button(b, 'Início').click(); await expect(a.getByText('Bruno saiu')).toBeVisible(); await expect(button(a, 'Jogar outra vez')).toBeVisible();
});

test('Jogar still finds a match when nobody else is looking', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita', '', true, account()); await expect(button(a, 'Classificação: Por classificar: faltam 5 partidas')).toBeVisible(); // the server knows nothing of them yet
  await button(a, 'Jogar').click(); const s = await found(a); expect(s).toBeGreaterThanOrEqual(9.5); expect(s).toBeLessThan(20);
  await expect(a.locator('.foe-sign')).toHaveAttribute('aria-label', /^(Ferro|Bronze|Prata|Ouro|Diamante|Lenda)$/); await a.screenshot({ path: `${SHOTS}/liga-encontro.png` });
  await inMatch(a); expect((await view(a)).others).toBe(1); expect(await league(a)).toMatchObject({ online: true, rank: { points: 1000, league: null, left: 5 }, lastRated: null });
  await button(a, 'Mensagens').click(); await button(a, 'Boa sorte!').click(); await expect(a.locator('.heard')).toContainText('RitaBoa sorte!');
  await giveUp(a); await expect(a.locator('.end h1')).toHaveText('Derrota', { timeout: 15_000 }); await expect(a.getByText('Sem ligação: os teus pontos de liga não mudaram')).toBeHidden();
  const after = await league(a); expect(after.lastRated).toMatchObject({ before: { points: 1000 }, after: { left: 4 } }); expect(after.rank).toEqual(after.lastRated!.after); expect(after.rank!.points).toBeLessThan(1000);
  await expect(a.locator('.end .league')).toContainText('Por classificar: faltam 4 partidas'); await fits(a);
  await button(a, 'Início').click(); await a.setViewportSize({ width: 568, height: 320 }); const chip = button(a, 'Classificação: Por classificar: faltam 4 partidas');
  await clear(a, chip); await a.screenshot({ path: `${SHOTS}/liga-inicio-por-classificar.png` });
});

/** The chip is big enough to touch, inside the screen, and on top of nothing on the first screen. */
async function clear(p: Page, chip: ReturnType<typeof button>): Promise<void> {
  const r = (await chip.boundingBox())!, w = p.viewportSize()!.width; expect(r.height).toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(44); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w - 12); expect(r.y).toBeGreaterThanOrEqual(8);
  for (const other of await p.locator('.home h1, .home .primary, .home-row button, .home-corner button:not(.rank-way), .civ-way').all()) { const o = (await other.boundingBox())!; expect(r.x >= o.x + o.width || o.x >= r.x + r.width || r.y >= o.y + o.height || o.y >= r.y + r.height, await other.textContent() ?? '').toBe(true); }
}

test('the league is read whole when the server is late with it and the other wants a rematch', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await Promise.all(['Maria_Fernanda_1', 'Vasco_Rocha_1998'].map(async n => phone(browser, n, '', true, await played(n))));
  // What the server says of the match waits, and is told as a promotion: nothing quicker than a real climb.
  let tell = (_: Partial<Extract<ToPage, { t: 'rated' }>>): void => {}, held = false;
  await b.routeWebSocket(/\/jogo$/, ws => { const far = ws.connectToServer(); far.onMessage(m => { const said = JSON.parse(String(m)) as ToPage; if (said.t !== 'rated') { ws.send(m); return; } held = true; tell = other => ws.send(JSON.stringify({ ...said, ...other })); }); });
  await b.goto(home); await strangers(a, b); await inMatch(a, b); await giveUp(a);
  await expect(b.locator('.end h1')).toHaveText('Vitória', { timeout: 15_000 }); await expect(b.locator('.end .league')).toBeHidden(); expect(held).toBe(true);
  const silver = (points: number) => ({ points, league: 'silver', left: 0, next: 1200 } as const), gold = { points: 1213, league: 'gold', left: 0, next: 1350 } as const;
  tell({ before: silver(1195), after: gold, why: undefined }); await expect(b.locator('.end .league')).toContainText('Subiste a Ouro!+18'); await expect(b.locator('.end .league')).toContainText('faltam 137 para Diamante');
  await button(a, 'Desforra').click(); await expect(b.getByText('Maria_Fernanda_1 quer a desforra')).toBeVisible(); await fits(b);
  await b.setViewportSize({ width: 844, height: 390 }); await b.waitForTimeout(700); await b.screenshot({ path: `${SHOTS}/liga-fim.png` });
  // The longest there is to say, with the village grown besides.
  tell({ before: silver(1132), after: silver(1132), why: 'same' }); await expect(b.locator('.end .league')).toContainText('Já jogaram três vezes hoje'); await b.locator('.grown').evaluate(e => { e.textContent = 'O teu povo cresceu: Acampamento!'; }); await fits(b);
  await b.locator('.grown').evaluate(e => { e.textContent = ''; }); await b.setViewportSize({ width: 568, height: 320 }); await b.screenshot({ path: `${SHOTS}/liga-fim-568.png` });
  await b.setViewportSize({ width: 932, height: 430 }); await b.waitForTimeout(700); await b.screenshot({ path: `${SHOTS}/liga-fim-932.png` }); await b.setViewportSize({ width: 568, height: 320 });
  await button(b, 'Início').click(); const chip = button(b, 'Classificação: Prata · 1132 pontos'); await clear(b, chip); await b.screenshot({ path: `${SHOTS}/liga-inicio-568.png` });
  await b.setViewportSize({ width: 844, height: 390 }); await clear(b, chip); await b.screenshot({ path: `${SHOTS}/liga-inicio.png` });
});

test('the league line is there even when the line breaks and is back between the end and the last screen', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = await regulars(browser), server = await holding(b, 'beat'); server.release(); await b.goto(home); await strangers(a, b); await inMatch(a, b); await giveUp(a);
  await expect.poll(async () => (await league(b)).lastRated, { timeout: 15_000, intervals: [50] }).not.toBeNull(); const greeted = server.said.filter(t => t === 'hi').length; server.cut();
  await expect.poll(() => server.said.filter(t => t === 'hi').length, { intervals: [50] }).toBe(greeted + 1); await expect.poll(async () => (await league(b)).online, { intervals: [50] }).toBe(false); expect(await scene(b)).toBe('match');
  await expect(b.locator('.end h1')).toHaveText('Vitória', { timeout: 15_000 }); await expect(b.locator('.end .league')).toContainText('Por classificar: faltam 4 partidas');
});

test('a search given up leads to no match, and one whose line breaks goes on', async ({ browser }) => {
  test.setTimeout(90_000);
  const a = await phone(browser, 'Rita'), line = await wired(a); await a.goto(home);
  await button(a, 'Jogar').click(); await a.waitForTimeout(2000); await button(a, 'Cancelar').click(); await expect.poll(() => scene(a)).toBe('home');
  await a.waitForTimeout(12_000); expect(await scene(a)).toBe('home');
  await button(a, 'Jogar').click(); await a.waitForTimeout(2000); line.cut(); await a.waitForTimeout(500); line.mend(); await inMatch(a); expect((await league(a)).online).toBe(true);
});

/** The real server, whose words wait from the first `kind` on until they are let through; `said` is all the page told it. */
async function holding(p: Page, kind: ToPage['t']): Promise<{ said: string[]; held(): number; release(): void; cut(): void }> {
  const said: string[] = [], waiting: (() => void)[] = []; let open = false, last: { close(): Promise<void> } | undefined;
  await p.routeWebSocket(/\/jogo$/, ws => {
    last = ws; const far = ws.connectToServer(); ws.onMessage(m => { said.push((JSON.parse(String(m)) as ToServer).t); far.send(m); });
    far.onMessage(m => { if (!open && (waiting.length || (JSON.parse(String(m)) as ToPage).t === kind)) waiting.push(() => ws.send(m)); else ws.send(m); });
  });
  return { said, held: () => waiting.length, release() { open = true; for (const go of waiting.splice(0)) go(); }, cut() { void last!.close(); } };
}
test('a match the server began before it heard of the cancelling is played all the same', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'), server = await holding(a, 'go'); await a.goto(home); await button(a, 'Jogar').click();
  await expect.poll(server.held, { timeout: 20_000 }).toBeGreaterThan(0); await button(a, 'Cancelar').click(); await expect.poll(() => scene(a)).toBe('home');
  await button(a, /^Perfil/).click(); await expect.poll(() => server.said).toContain('stop'); server.release();
  await expect(a.locator('.versus .theirs')).toHaveText(/./); expect(await scene(a)).toBe('search'); await expect(a.locator('dialog[open]')).toHaveCount(0);
  await inMatch(a); expect((await league(a)).online).toBe(true); expect(server.said).not.toContain('leave');
});
test('a room asked for right after a search is given up waits for the server to say the search is over', async ({ browser }) => {
  const a = await phone(browser, 'Rita'), server = await holding(a, 'stopped'); await a.goto(home); await button(a, 'Jogar').click(); await expect.poll(() => server.said.length).toBeGreaterThan(0); await a.waitForTimeout(500);
  await button(a, 'Cancelar').click(); await expect.poll(server.held).toBeGreaterThan(0); await button(a, 'Partida com amigos').click(); await a.waitForTimeout(300); expect(server.said).not.toContain('make');
  server.release(); await expect(seats(a)).toHaveText(['Rita']); expect(server.said).toContain('make');
});

test('a room given up for Jogar is not made after all', async ({ browser }) => {
  const a = await phone(browser, 'Rita'), server = await holding(a, 'stopped'); await a.goto(home); await button(a, 'Jogar').click(); await a.waitForTimeout(500);
  await button(a, 'Cancelar').click(); await expect.poll(server.held).toBeGreaterThan(0); await button(a, 'Partida com amigos').click(); await button(a, 'Jogar').click();
  await expect(a.getByText('A ligar', { exact: true })).toBeHidden(); server.release(); await a.waitForTimeout(1000); expect(server.said).not.toContain('make'); expect(await scene(a)).toBe('search');
});
test('a match found too late takes the place of the challenge of the day', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'), server = await holding(a, 'go'); await a.goto(home); await button(a, 'Jogar').click();
  await expect.poll(server.held, { timeout: 20_000 }).toBeGreaterThan(0); await button(a, 'Cancelar').click(); await button(a, /^Desafio do dia/).click(); await a.locator('dialog[open] button[value=go]').click();
  await inMatch(a); expect((await league(a)).online).toBe(false); server.release();
  await expect.poll(async () => (await league(a)).online, { timeout: 20_000 }).toBe(true); await inMatch(a); expect(server.said).not.toContain('leave');
});
test('a line that breaks once somebody is found does not look again', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'), server = await holding(a, 'go'); await a.goto(home); await button(a, 'Jogar').click();
  await expect.poll(server.held, { timeout: 20_000 }).toBeGreaterThan(0); server.release(); await expect(a.locator('.versus .theirs')).toHaveText(/./); server.cut();
  await expect.poll(() => server.said.filter(t => t === 'hi').length, { timeout: 15_000 }).toBe(2); await inMatch(a); expect(server.said).not.toContain('find');
});

/** What is wrong with how a window sits on the screen: off it, touching its edge, wider than it is, or with a button too small. */
async function sits(p: Page, window: string): Promise<string[]> {
  return p.locator(window).evaluate(box => {
    const bad: string[] = [], b = box.getBoundingClientRect();
    if (b.left < 8 || b.top < 4 || b.right > innerWidth - 8 || b.bottom > innerHeight - 4) bad.push(`the window: ${b.left} ${b.top} ${b.right} ${b.bottom}`);
    for (const e of [box, ...box.querySelectorAll('ol')]) if (e.scrollWidth > e.clientWidth) bad.push(`it scrolls sideways: ${e.tagName}`);
    for (const e of box.querySelectorAll('button')) { const r = e.getBoundingClientRect(); if (r.width < 44 || r.height < 44 || r.bottom > b.bottom || r.top < b.top) bad.push(`button: ${e.textContent} ${r.width} by ${r.height}`); }
    return bad;
  });
}
const table = (p: Page) => p.getByRole('dialog', { name: 'Classificação' });

test('the chip opens the table, with ten lines that say nothing of who is who', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'), server = await holding(a, 'beat'); await a.goto(home);
  await button(a, 'Classificação').click(); const rows = table(a).locator('ol li'); await expect(rows).toHaveCount(10);
  expect(await rows.evaluateAll(all => all.map(li => (li as HTMLLIElement).value))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(await rows.evaluateAll(all => all.every(li => [...li.children].map(c => c.classList[0]).join() === 'pos,emblem,swatch,who,points'))).toBe(true);
  for (const text of await rows.allInnerTexts()) expect(text).not.toMatch(/Computador/);
  await expect(table(a).getByText(/Por classificar/)).toBeHidden(); // with no account there is nothing to be placed
  for (const [w, h] of [[568, 320], [320, 568], [844, 390]]) { await a.setViewportSize({ width: w, height: h }); expect(await sits(a, 'dialog.league-table'), `${w} by ${h}`).toEqual([]); }
  // The line was only there to ask: once the window closes, another is needed.
  await a.keyboard.press('Escape'); await expect(table(a)).toBeHidden();
  await button(a, /^Classificação/).click(); await expect(rows).toHaveCount(10); expect(server.said).toEqual(['hi', 'table', 'hi', 'table']);
  await button(a, 'Fechar').click(); await expect(table(a)).toBeHidden();
});

test('somebody placed finds themselves in the table, and the standing is there after a reload', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita', '', true, account());
  const row = (pos: number, name: string, points: number, me?: true) => ({ pos, name, look: { color: 'seat', flag: 'plain', village: 'plain' }, league: leagueOf(points), points, ...(me ? { me } : {}) });
  const top = [1684, 1651, 1622, 1590, 1561, 1533, 1507, 1492, 1476, 1463].map((points, i) => row(i + 1, `Jogador_${i + 1}`, points)), near = [row(130, 'maria.neves', 1141), row(131, 'Leo77', 1139), row(132, 'Rita', 1132, true), row(133, 'Fabio_reis', 1130), row(134, 'Vasco_Rocha_1998', 1127)];
  const rank = { points: 1132, league: 'silver', left: 0, next: 1200 } as const;
  await a.routeWebSocket(/\/jogo$/, ws => ws.onMessage(m => { const said = JSON.parse(String(m)) as ToServer; ws.send(JSON.stringify((said.t === 'hi' ? { t: 'hi', name: 'Rita', back: false, playing: false, rank, account: true } : { t: 'table', top, near, me: 132 }) satisfies ToPage)); }));
  await a.goto(home); await button(a, /^Classificação: Prata/).click(); const rows = table(a).locator('ol li'); await expect(rows).toHaveCount(15);
  await expect(table(a).locator('li.me .who')).toHaveText('Tu (Rita)'); await expect(table(a).locator('li.jump .pos')).toHaveText('130'); await expect(table(a).getByText(/Por classificar/)).toBeHidden();
  // Their own line is in sight without a touch, with those beside them, and only the list has moved.
  const still = (): Promise<number[]> => a.evaluate(() => [scrollY, document.querySelector('#ui')!.scrollTop, document.querySelector('dialog.league-table')!.scrollTop]);
  const seen = async (): Promise<void> => { for (const i of [11, 12, 13]) await expect(rows.nth(i)).toBeInViewport({ ratio: 1 }); expect(await still()).toEqual([0, 0, 0]); };
  await seen(); await a.screenshot({ path: `${SHOTS}/liga-tabela.png` });
  await button(a, 'Fechar').click(); await a.setViewportSize({ width: 568, height: 320 }); await button(a, /^Classificação/).click(); await expect(rows).toHaveCount(15); await seen();
  expect(await sits(a, 'dialog.league-table')).toEqual([]); await a.screenshot({ path: `${SHOTS}/liga-tabela-568.png` });
  await a.setViewportSize({ width: 320, height: 568 }); expect(await sits(a, 'dialog.league-table')).toEqual([]);
  await a.setViewportSize({ width: 844, height: 390 }); await a.unrouteAll(); await a.routeWebSocket(/\/jogo$/, () => { /* silence */ }); await a.reload();
  await expect(button(a, 'Classificação: Prata · 1132 pontos')).toBeVisible();
  // No answer is said to be no line; one that comes later still fills the window.
  await button(a, /^Classificação/).click(); await expect(table(a).getByText('A carregar…')).toBeVisible(); await expect(table(a).getByText(/^Sem ligação\. A classificação/)).toBeVisible({ timeout: 8000 });
});

test('a table that cannot be had is said not to be there, and comes when asked for again', async ({ browser }) => {
  const a = await phone(browser, 'Rita'); let down = true;
  await a.routeWebSocket(/\/jogo$/, ws => { const far = ws.connectToServer(); far.onMessage(m => { const said = JSON.parse(String(m)) as ToPage; ws.send(down && said.t === 'table' ? JSON.stringify({ t: 'table', top: [], near: [], me: null } satisfies ToPage) : m); }); });
  await a.goto(home); await button(a, 'Classificação').click(); await expect(table(a).getByText('A classificação não está disponível agora. Tenta outra vez mais tarde.')).toBeVisible(); await expect(table(a).locator('ol li')).toHaveCount(0); await expect(table(a).getByText(/Por classificar/)).toBeHidden();
  await a.setViewportSize({ width: 568, height: 320 }); expect(await sits(a, 'dialog.league-table')).toEqual([]); await a.screenshot({ path: `${SHOTS}/liga-tabela-indisponivel.png` });
  await button(a, 'Fechar').click(); down = false; await button(a, /^Classificação/).click(); await expect(table(a).locator('ol li')).toHaveCount(10); await expect(table(a).getByText(/não está disponível/)).toBeHidden();
});

test('leaving the table is asked for twice, and leaves the player still to be placed', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita', '', true, await played('Rita')); await button(a, /^Classificação/).click(); await expect(table(a).locator('ol li')).toHaveCount(10); await expect(table(a).getByText('Por classificar: faltam 4 partidas')).toBeVisible(); await button(a, 'Fechar').click();
  await button(a, /^Perfil/).click(); await button(a, 'Sair da classificação').click(); const sure = a.getByRole('dialog', { name: 'Sair da classificação' });
  await expect(sure.getByText('Apagar os teus pontos de liga? Voltas a começar por classificar.')).toBeVisible();
  await a.setViewportSize({ width: 568, height: 320 }); expect(await sits(a, 'dialog.ask[open]')).toEqual([]);
  await a.screenshot({ path: `${SHOTS}/liga-sair.png` });
  await sure.getByRole('button', { name: 'Cancelar' }).click(); await expect(sure).toBeHidden(); await expect(button(a, 'Sair da classificação')).toBeVisible();
  await button(a, 'Sair da classificação').click(); await sure.getByRole('button', { name: 'Apagar' }).click();
  await expect(a.getByText('Saíste da classificação')).toBeVisible(); await button(a, 'Está bem').click(); await expect(a.locator('dialog[open]')).toHaveCount(0);
  await expect(button(a, 'Classificação: Por classificar: faltam 5 partidas')).toBeVisible();
});

const unleft = 'Não conseguimos confirmar a saída da classificação. Vê se os teus pontos ainda lá estão e, se for preciso, tenta outra vez.';
test('leaving the table with no answer is said to have failed', async ({ browser }) => {
  const a = await phone(browser, 'Rita', '', true, account()); await a.routeWebSocket(/\/jogo$/, () => { /* silence */ }); await a.goto(home);
  await button(a, /^Perfil/).click(); await button(a, 'Sair da classificação').click(); await button(a, 'Apagar').click();
  await expect(a.getByText(unleft)).toBeVisible({ timeout: 8000 }); await expect(a.getByText(/Não foi possível ligar/)).toBeHidden();
});
test('leaving the table that fails during a match is told on the last screen', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita', '', true, account()); await a.routeWebSocket(/\/jogo$/, () => { /* silence */ }); await a.goto(home);
  await button(a, /^Perfil/).click(); await button(a, 'Sair da classificação').click(); await button(a, 'Apagar').click(); await button(a, 'Jogar').click();
  // Not over the search nor the match, which it would only be in the way of.
  await a.waitForTimeout(5500); await expect(a.getByText(unleft)).toBeHidden(); await inMatch(a); await expect(a.getByText(unleft)).toBeHidden();
  await giveUp(a); await expect(a.locator('.end h1')).toHaveText('Derrota', { timeout: 15_000 }); await expect(a.getByText(unleft)).toBeVisible();
  await button(a, 'Está bem').click(); await a.waitForTimeout(500); await expect(a.getByText(unleft)).toBeHidden();
});

test('with a server that never answers, the match is played on the phone and the last screen says the league did not move', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'); await a.routeWebSocket(/\/jogo$/, () => { /* silence */ }); await a.goto(home);
  await button(a, 'Jogar').click(); await inMatch(a); expect(await league(a)).toEqual({ online: false, rank: null, lastRated: null });
  await giveUp(a); await expect(a.getByText('Sem ligação: os teus pontos de liga não mudaram')).toBeVisible({ timeout: 15_000 });
  await expect(a.locator('.end .league')).toBeHidden(); await fits(a); await a.setViewportSize({ width: 844, height: 390 }); await a.waitForTimeout(700); await a.screenshot({ path: `${SHOTS}/liga-fim-sem-ligacao.png` });
});

test('a full server says so, and the search ends at the first screen', async ({ browser }) => {
  const a = await phone(browser, 'Rita');
  await a.routeWebSocket(/\/jogo$/, ws => { ws.onMessage(() => { for (const m of [{ t: 'hi', name: 'Rita', back: false, playing: false, rank: null, account: false }, { t: 'no', why: 'busy', back: false }] satisfies ToPage[]) ws.send(JSON.stringify(m)); }); });
  await a.goto(home); await button(a, 'Jogar').click(); await expect(a.getByText(/Há demasiada gente a jogar/)).toBeVisible({ timeout: 15_000 }); expect(await scene(a)).toBe('home');
});

test('a wrong code says so, a name can be changed, and an insult cannot', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'); await a.screenshot({ path: `${SHOTS}/22-inicio.png` });
  await button(a, 'Tenho um código').click(); await a.getByRole('textbox', { name: 'Código da sala' }).fill('zzzz'); await a.screenshot({ path: `${SHOTS}/23-codigo.png` }); await a.keyboard.press('Enter');
  await expect(a.getByText(/Essa sala não existe/)).toBeVisible({ timeout: 15_000 }); await button(a, 'Está bem').click();
  await button(a, /Mudar/).click(); const box = a.getByRole('textbox', { name: 'A tua alcunha' }); await box.fill('merda'); await button(a, 'Guardar').click(); await expect(a.getByText('Escolhe outra alcunha')).toBeVisible(); await box.fill('Rainha Rita'); await button(a, 'Guardar').click(); await expect(a.locator('.nick b')).toHaveText('Rainha Rita');
  await button(a, 'Partida com amigos').click(); await expect(seats(a)).toHaveText(['Rainha Rita'], { timeout: 15_000 }); await expect(button(a, 'Pronto')).toBeDisabled();
});

const nameBox = (p: Page) => p.getByRole('textbox', { name: 'A tua alcunha' });
test('nobody plays under a name they did not choose', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, '', '', false); await expect(button(a, 'Escolher alcunha')).toBeVisible();
  await button(a, 'Jogar').click(); await expect(nameBox(a)).toBeVisible(); await expect(nameBox(a)).toHaveValue(''); await a.waitForTimeout(600); await a.screenshot({ path: `${SHOTS}/61-nome.png` });
  await button(a, 'Cancelar').click(); await expect(a.locator('dialog[open]')).toHaveCount(0); await a.waitForTimeout(300); expect(await scene(a)).toBe('home');
  await button(a, 'Jogar').click(); await button(a, 'Guardar').click(); await expect(a.getByText('Escolhe outra alcunha')).toBeVisible(); expect(await scene(a)).toBe('home');
  await nameBox(a).fill('Rita'); await button(a, 'Guardar').click(); await expect.poll(() => scene(a)).toBe('search');
  await button(a, 'Cancelar').click(); await expect(a.locator('.nick b')).toHaveText('Rita'); await button(a, 'Jogar').click(); await expect.poll(() => scene(a)).toBe('search'); // asked only once
});
test('a name from before is asked for once, but never in the middle of a room', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Lobo_Rita', '', false); await button(a, 'Partida com amigos').click(); await expect(nameBox(a)).toHaveValue(''); await nameBox(a).fill('Rita'); await button(a, 'Guardar').click();
  const code = a.locator('output.code'); await expect(code).toHaveText(/^[A-Z]{4}$/, { timeout: 15_000 }); await expect(seats(a)).toHaveText(['Rita']); const was = await code.textContent();
  await a.evaluate(() => { localStorage.removeItem('tres-eras.alcunha-escolhida'); localStorage.setItem('tres-eras.alcunha', 'Lobo_Rita'); }); await a.reload();
  await expect(code).toHaveText(was!, { timeout: 15_000 }); await expect(seats(a)).toHaveText(['Lobo_Rita']); await expect(a.locator('dialog[open]')).toHaveCount(0);
});
test('an invitation asks for a name before it leads into the room, and so does a code', async ({ browser }) => {
  test.setTimeout(60_000);
  const [a] = await party(browser, ['Rita']), code = (await a.locator('output.code').textContent())!;
  const b = await phone(browser, '', `?sala=${code}`, false); await expect(nameBox(b)).toBeVisible(); await button(b, 'Cancelar').click(); await b.waitForTimeout(500); expect(await scene(b)).toBe('home'); await expect(seats(a)).toHaveCount(1);
  await button(b, 'Tenho um código').click(); await b.getByRole('textbox', { name: 'Código da sala' }).fill(code); await b.keyboard.press('Enter'); await expect(nameBox(b)).toBeVisible(); await nameBox(b).fill('Bruno'); await b.keyboard.press('Enter'); await expect(seats(a)).toHaveText(['Rita', 'Bruno'], { timeout: 15_000 });
  const c = await phone(browser, 'Lobo_Ze', `?sala=${code}`, false); await expect(nameBox(c)).toHaveValue(''); await nameBox(c).fill('Marta'); await button(c, 'Guardar').click(); await expect(seats(a)).toHaveText(['Rita', 'Bruno', 'Marta'], { timeout: 15_000 });
});
test('whoever comes back to a room with no name at all is sent home to choose one', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, '', '', false); await a.evaluate(() => localStorage.setItem('tres-eras.em-jogo', `${Date.now()} BCDF`)); await a.reload();
  await expect(nameBox(a)).toBeVisible({ timeout: 15_000 }); await expect(nameBox(a)).toHaveValue(''); expect(await scene(a)).toBe('home'); await expect(a.locator('dialog[open]')).toHaveCount(1);
});

test('a name the server refuses is said to be refused, and cannot be kept again', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita');
  // A server that has learnt a new word since this page was opened.
  await a.routeWebSocket(/\/jogo$/, ws => { const far = ws.connectToServer(); ws.onMessage(m => { const said = JSON.parse(String(m)) as { t: string; name?: string }; if (said.t === 'hi' && said.name === 'Rita') ws.send(JSON.stringify({ t: 'no', why: 'name', back: false })); else far.send(m); }); });
  await a.goto(home); const box = a.locator('dialog[open]'), bad = box.getByText('Escolhe outra alcunha');
  for (const way of ['Jogar', 'Partida com amigos']) {
    await button(a, way).click(); await expect(nameBox(a)).toHaveValue('Rita', { timeout: 15_000 }); expect(await scene(a)).toBe('home'); await expect(bad).toBeVisible(); await expect(bad).not.toHaveClass(/why/);
    await button(a, 'Guardar').click(); await expect(bad).toBeVisible(); await nameBox(a).fill(' Rita '); await a.keyboard.press('Enter'); await a.waitForTimeout(300); await expect(bad).toBeVisible(); await button(a, 'Cancelar').click();
  }
  await button(a, /Mudar/).click(); await expect(nameBox(a)).toHaveValue('Rita'); await expect(bad).toHaveCount(0); await button(a, 'Guardar').click(); await expect(bad).toBeVisible();
  await nameBox(a).fill('Marta'); await button(a, 'Guardar').click(); await expect(box).toHaveCount(0); await button(a, 'Partida com amigos').click(); await expect(seats(a)).toHaveText(['Marta'], { timeout: 15_000 });
});

test('the link of the room is one touch away, and leads straight into it even after the room closed', async ({ browser }) => {
  test.setTimeout(60_000);
  const a = await phone(browser, 'Rita'); await a.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home.slice(0, -1) }); await button(a, 'Partida com amigos').click();
  await expect(a.getByText('Quem abrir o link entra logo nesta sala')).toBeVisible({ timeout: 15_000 }); await button(a, 'Copiar link').click(); await expect(a.getByText(/Link copiado/)).toBeVisible();
  await a.screenshot({ path: `${SHOTS}/38-convite.png` });
  const url = await a.evaluate(() => navigator.clipboard.readText()), code = (await a.locator('output.code').textContent())!; expect(url).toBe(`${home}?sala=${code}`);
  const b = await phone(browser, 'Bruno', url.slice(home.length)); await expect(seats(b)).toHaveText(['Rita', 'Bruno'], { timeout: 15_000 });
  await button(a, 'Sair').click(); await button(b, 'Sair').click(); await expect(button(b, 'Jogar')).toBeVisible();
  const c = await phone(browser, 'Marta', url.slice(home.length)); await expect(c.locator('output.code')).toHaveText(code, { timeout: 15_000 }); await expect(seats(c)).toHaveText(['Marta']);
});
test('on a phone the link goes through its own sheet', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), p = await c.newPage();
  await p.addInitScript(() => { navigator.share = async d => { (window as unknown as { gave: unknown }).gave = d; }; localStorage.setItem('tres-eras.alcunha', 'Rita'); localStorage.setItem('tres-eras.alcunha-escolhida', '1'); });
  await p.goto(home); await button(p, 'Partida com amigos').click(); await button(p, 'Partilhar link').click({ timeout: 15_000 });
  expect(await p.evaluate(() => (window as unknown as { gave: ShareData }).gave.url)).toBe(`${home}?sala=${await p.locator('output.code').textContent()}`);
});
test('a room outlives the server that held it, for those still in it', async ({ browser }) => {
  test.setTimeout(60_000);
  const [a, b] = await party(browser, ['Rita', 'Bruno']), code = await a.locator('output.code').textContent(); await expect(seats(a)).toHaveCount(2);
  const port = new URL(home).port; server.kill(); await expect(a.getByText(/Sem ligação/)).toBeVisible({ timeout: 15_000 });
  server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: port, ROOT: 'dist', PASS_KEYS: firebase.keys } });
  for (const p of [a, b]) { await expect(p.getByText(/Sem ligação/)).toHaveCount(0, { timeout: 15_000 }); await expect(p.locator('output.code')).toHaveText(code!); await expect(p.locator('dialog[open]')).toHaveCount(0); }
  await expect.poll(async () => (await seats(a).allTextContents()).sort(), { timeout: 15_000 }).toEqual(['Bruno', 'Rita']); await expect(seats(b)).toHaveCount(2);
});
