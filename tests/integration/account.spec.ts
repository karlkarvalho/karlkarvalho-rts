// The player's account, with the real page and server, and Firebase imitated.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { type ChildProcess, spawn } from 'node:child_process';
import type { PlayerView } from '../../src/sim/vision';
import { type Firebase, imitateFirebase } from './pass';

test.use({ viewport: { width: 844, height: 390 }, launchOptions: { ...(process.env.PAGE_SHOT_BROWSER ? { executablePath: process.env.PAGE_SHOT_BROWSER } : { channel: 'chrome' }), args: ['--enable-gpu', '--ignore-gpu-blocklist'] } });
const SHOTS = 'production/qa/evidence', errors: string[] = [];
let server: ChildProcess, home = '', firebase: Firebase;
test.beforeAll(async ({}, info) => {
  const port = 18280 + info.workerIndex; home = `http://localhost:${port}/`; firebase = await imitateFirebase();
  server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), ROOT: 'dist', PASS_KEYS: firebase.keys } });
  await new Promise<void>((done, fail) => { server.stdout!.on('data', d => { if (String(d).includes('Três Eras em')) done(); }); server.on('exit', () => fail(new Error('the server did not start'))); });
});
test.afterAll(() => { server.kill(); firebase.close(); });
test.beforeEach(() => { errors.length = 0; firebase.down = false; firebase.slow = 0; firebase.asked.length = 0; });
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map(c => c.close())); expect(errors).toEqual([]); });

/** A phone; `xp` as if they had played before. */
async function phone(browser: Browser, name: string, xp = 0): Promise<Page> {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 } }); await firebase.serve(c);
  await c.addInitScript(([name, xp]) => { localStorage.setItem('tres-eras.dicas', 'vistas'); if (localStorage.getItem('began')) return; localStorage.setItem('began', '1'); if (name) { localStorage.setItem('tres-eras.alcunha', name); localStorage.setItem('tres-eras.alcunha-escolhida', '1'); } if (xp) localStorage.setItem('tres-eras.perfil', JSON.stringify({ xp, played: 9, won: 4 })); }, [name, xp] as const);
  const p = await c.newPage(); p.on('pageerror', e => errors.push(`${name}: ${e.message}`)); await p.goto(home); return p;
}
let made = 0;
const newEmail = (): string => `jogador${++made}-${Date.now()}@exemplo.pt`, SECRET = 'segredo-1';
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' }), scene = (p: Page) => p.evaluate(() => window.game!.scene), rank = (p: Page) => p.evaluate(() => window.game!.rank);
const box = (p: Page) => p.getByRole('dialog', { name: 'Guardar o meu progresso' }), profile = (p: Page) => p.getByRole('dialog', { name: 'Perfil' });
const xp = (p: Page) => p.evaluate(() => (JSON.parse(localStorage.getItem('tres-eras.perfil') ?? '{}') as { xp?: number }).xp ?? 0), kept = (p: Page) => p.evaluate(() => (JSON.parse(localStorage.getItem('tres-eras.conta') || '{}') as { last?: string | null }).last ?? null);
async function openBox(p: Page): Promise<void> { if (!await profile(p).isVisible()) await button(p, /^Perfil/).click(); await button(p, 'Guardar o meu progresso').click(); await expect(box(p)).toBeVisible(); }
async function fill(p: Page, email: string, secret = SECRET): Promise<void> { await box(p).getByLabel('Email').fill(email); await box(p).getByLabel('Palavra-passe', { exact: true }).fill(secret); }
async function sign(p: Page, how: 'Entrar' | 'Criar conta', email: string): Promise<void> { await openBox(p); await fill(p, email); await box(p).getByRole('button', { name: how }).click(); await expect(box(p)).toBeHidden(); }
const inMatch = async (p: Page): Promise<void> => { await expect.poll(() => scene(p), { timeout: 40_000 }).toBe('match'); await expect.poll(() => p.evaluate(() => (window.game!.state as PlayerView).tick), { timeout: 40_000 }).toBeGreaterThan(3); };
async function giveUp(p: Page): Promise<void> { await button(p, 'Menu').click(); await button(p, 'Desistir').first().click(); await button(p, 'Desistir').last().click(); await expect(p.locator('.end h1')).toBeVisible({ timeout: 15_000 }); }
/** What of an open window is off the screen, cut, or too small to touch. */
const spills = (p: Page) => p.locator('dialog[open]').last().evaluate(d => {
  const bad: string[] = [], b = d.getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) bad.push(`the window: ${b.left} ${b.top} ${b.right} ${b.bottom}`);
  if (d.scrollHeight > d.clientHeight || d.scrollWidth > d.clientWidth) bad.push(`it scrolls: ${d.scrollWidth} by ${d.scrollHeight} in ${d.clientWidth} by ${d.clientHeight}`);
  for (const e of d.querySelectorAll('button, input')) { const r = e.getBoundingClientRect(); if (r.width && (r.width < 43.9 || r.height < 43.9)) bad.push(`small: ${e.textContent} ${r.width} by ${r.height}`); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) bad.push(`cut: ${e.textContent}`); }
  return bad;
});
const sizes = async (p: Page, all: [number, number][] = [[844, 390], [667, 375]]): Promise<void> => { for (const [width, height] of all) { await p.setViewportSize({ width, height }); await expect.poll(() => spills(p), { message: `${width} by ${height}` }).toEqual([]); } await p.setViewportSize({ width: 844, height: 390 }); };

test('plays without an account, and is told what one would do', async ({ browser }) => {
  test.setTimeout(90_000); const p = await phone(browser, 'Rita'); await expect(button(p, 'Classificação')).toBeVisible(); await button(p, 'Jogar').click(); await inMatch(p); expect(await p.evaluate(() => window.game!.online)).toBe(true); expect(await rank(p)).toBeNull(); await giveUp(p);
  await expect(p.getByText('Com conta, esta partida contava para a liga')).toBeVisible(); expect(await rank(p)).toBeNull(); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/conta-fim-sem-conta.png` }); expect(firebase.asked).toEqual([]);
});

test('keeps the progress, and finds it on another phone, name and all', async ({ browser }) => {
  const email = newEmail(), a = await phone(browser, 'Rita', 3000); await openBox(a); await a.waitForTimeout(400); await a.screenshot({ path: `${SHOTS}/conta-entrar.png` }); await button(a, 'Fechar').last().click(); await sign(a, 'Criar conta', email); await expect.poll(() => kept(a)).not.toBeNull();
  await expect(profile(a).getByText(email)).toBeVisible(); await expect(profile(a).getByRole('button', { name: 'Guardar o meu progresso' })).toBeHidden(); await a.waitForTimeout(400); await a.screenshot({ path: `${SHOTS}/conta-perfil.png` });
  const b = await phone(browser, ''); await sign(b, 'Entrar', email); await expect.poll(() => xp(b)).toBe(3000); await expect(profile(b).locator('.who-name')).toHaveText('Rita'); await b.reload(); await expect(button(b, /^Perfil/)).toBeVisible(); expect(await xp(b)).toBe(3000);
  await button(b, /^Perfil/).click(); await expect(profile(b).getByText(email)).toBeVisible();
});

test('counts for the league with an account, and sends what the match gave', async ({ browser }) => {
  test.setTimeout(90_000); const p = await phone(browser, 'Rita'); await sign(p, 'Criar conta', newEmail()); await expect(button(p, 'Classificação: Por classificar: faltam 5 partidas')).toBeAttached(); await button(p, 'Fechar').last().click();
  await button(p, 'Jogar').click(); await inMatch(p); await giveUp(p); await expect(p.locator('.end .league')).toContainText('Por classificar: faltam 4 partidas'); await expect(p.getByText(/Com conta/)).toBeHidden(); const now = await xp(p);
  await expect.poll(async () => (JSON.parse(await kept(p) ?? '{}') as { xp?: number; played?: number })).toMatchObject({ xp: now, played: 1 });
});

test('asks before mixing two people on one phone', async ({ browser }) => {
  const [one, two] = [newEmail(), newEmail()], other = await phone(browser, 'Bruno', 100); await sign(other, 'Criar conta', two); await expect.poll(() => kept(other)).not.toBeNull();
  const p = await phone(browser, 'Rita', 3000); await sign(p, 'Criar conta', one); await expect.poll(() => kept(p)).not.toBeNull();
  // The session goes, and the progress stays: as when the browser drops it, or the account is signed out elsewhere.
  await p.evaluate(async () => { for (const d of await indexedDB.databases()) if (d.name?.startsWith('firebase')) await new Promise(ok => { const r = indexedDB.open(d.name!); r.onsuccess = () => { const db = r.result, t = db.transaction([...db.objectStoreNames], 'readwrite'); for (const s of db.objectStoreNames) t.objectStore(s).clear(); t.oncomplete = () => { db.close(); ok(0); }; }; }); localStorage.removeItem('firebase:authUser:imitated:[DEFAULT]'); }); await p.reload();
  const whose = p.getByRole('dialog', { name: 'Este telemóvel tem progresso de outra conta' });
  await sign(p, 'Entrar', two); await expect(whose).toBeVisible(); expect(await xp(p)).toBe(3000); await sizes(p); await whose.getByRole('button', { name: 'Cancelar' }).click(); await expect(profile(p).getByRole('button', { name: 'Guardar o meu progresso' })).toBeVisible(); expect(await xp(p)).toBe(3000);
  await sign(p, 'Entrar', two); await whose.getByRole('button', { name: 'Usar só o da conta' }).click(); await expect.poll(() => xp(p)).toBe(100); await expect(profile(p).locator('.who-name')).toHaveText('Bruno');
});

test('says what went wrong, and lets them try again', async ({ browser }) => {
  const email = newEmail(), p = await phone(browser, 'Rita'); firebase.add(email); await openBox(p); await fill(p, email, 'errada-1'); await box(p).getByRole('button', { name: 'Entrar' }).click(); await expect(box(p).getByText('Email ou palavra-passe errados')).toBeVisible(); await sizes(p); await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/conta-erro.png` });
  await box(p).getByRole('button', { name: 'Criar conta' }).click(); await expect(box(p).getByText('Esse email já tem conta: toca em Entrar')).toBeVisible(); await fill(p, newEmail(), '123'); await box(p).getByRole('button', { name: 'Criar conta' }).click(); await expect(box(p).getByText('Escolhe uma palavra-passe mais comprida')).toBeVisible();
  firebase.down = true; await fill(p, email); await box(p).getByRole('button', { name: 'Entrar' }).click(); await expect(box(p).getByText('Sem ligação. Tenta outra vez.')).toBeVisible(); firebase.down = false;
  await button(p, 'Esqueci-me da palavra-passe').click(); await expect(box(p).getByText('Se esse email tiver conta, vai receber uma mensagem')).toBeVisible(); await sizes(p);
  await box(p).getByLabel('Palavra-passe', { exact: true }).press('Enter'); await expect(box(p)).toBeHidden(); await expect(profile(p).getByText(email)).toBeVisible();
});

test('signs in once for two taps, and minds no window closed meanwhile', async ({ browser }) => {
  const email = newEmail(), p = await phone(browser, 'Rita', 3000); firebase.add(email); await openBox(p); await fill(p, email); firebase.slow = 400; const enter = box(p).getByRole('button', { name: 'Entrar' }); await enter.dblclick(); await button(p, 'Fechar').last().click(); await expect(box(p)).toBeHidden();
  await expect(profile(p).getByText(email)).toBeVisible({ timeout: 10_000 }); expect(firebase.asked.filter(x => x === 'signInWithPassword')).toHaveLength(1); await expect(p.getByText(/Não foi possível|Sem ligação/)).toHaveCount(0);
});

test('goes back to the match after a break with no pass to be had', async ({ browser }) => {
  test.setTimeout(90_000); const p = await phone(browser, 'Rita'); await sign(p, 'Criar conta', newEmail()); await expect.poll(() => kept(p)).not.toBeNull(); await button(p, 'Fechar').last().click(); await button(p, 'Jogar').click(); await inMatch(p);
  const at = await p.evaluate(() => (window.game!.state as PlayerView).tick); firebase.down = true; await p.reload(); await inMatch(p); expect(await p.evaluate(() => window.game!.online)).toBe(true); expect(await p.evaluate(() => (window.game!.state as PlayerView).tick)).toBeGreaterThan(at);
  await giveUp(p); await expect(p.locator('.end .league')).toContainText('Por classificar: faltam 4 partidas');
});

test('leaves the phone as new after signing out', async ({ browser }) => {
  const email = newEmail(), p = await phone(browser, 'Rita', 3000); await sign(p, 'Criar conta', email); await expect.poll(() => kept(p)).not.toBeNull(); await expect(button(p, /^Classificação: Por/)).toBeAttached(); await button(p, 'Sair da conta').click();
  await expect(profile(p).getByRole('button', { name: 'Guardar o meu progresso' })).toBeVisible(); expect(await xp(p)).toBe(0); await expect(profile(p).locator('.who-name')).toBeHidden(); expect(await rank(p)).toBeNull(); await p.reload(); await button(p, /^Perfil/).click(); await expect(profile(p).getByRole('button', { name: 'Guardar o meu progresso' })).toBeVisible();
  await sign(p, 'Entrar', email); await expect.poll(() => xp(p)).toBe(3000); await expect(profile(p).locator('.who-name')).toHaveText('Rita');
});

test('erases the account after asking who it is again', async ({ browser }) => {
  const email = newEmail(), p = await phone(browser, 'Rita', 3000), end = p.getByRole('dialog', { name: 'Apagar conta' }); await sign(p, 'Criar conta', email); await expect.poll(() => kept(p)).not.toBeNull(); await button(p, 'Apagar conta').click(); await expect(end.getByText('Não se pode desfazer.')).toBeVisible(); await sizes(p);
  await end.getByLabel('Palavra-passe', { exact: true }).fill('errada-1'); await end.getByRole('button', { name: 'Apagar conta' }).click(); await expect(end.getByText('Email ou palavra-passe errados')).toBeVisible(); expect(firebase.users.has(email)).toBe(true); expect(await xp(p)).toBe(3000);
  await end.getByLabel('Palavra-passe', { exact: true }).fill(SECRET); await end.getByRole('button', { name: 'Apagar conta' }).click(); await expect(p.getByText('A tua conta foi apagada')).toBeVisible(); expect(firebase.users.has(email)).toBe(false); expect(await xp(p)).toBe(0);
});

test('has every button of the windows at least 44 px tall, inside the screen', async ({ browser }) => {
  const p = await phone(browser, 'Rita', 3000); await openBox(p); await sizes(p, [[844, 390], [667, 375], [932, 430]]); await button(p, 'Fechar').last().click(); await sign(p, 'Criar conta', newEmail());
  for (const [width, height] of [[844, 390], [667, 375]]) { await p.setViewportSize({ width, height }); await expect.poll(async () => (await spills(p)).filter(x => width === 667 ? !x.startsWith('it scrolls') : true), { message: `${width} by ${height}` }).toEqual([]); }
});
