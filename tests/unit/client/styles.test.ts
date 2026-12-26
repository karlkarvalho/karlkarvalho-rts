// The two style sheets share one page: a name with two meanings breaks whichever came first.
import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (file: string): string => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const hud = read('src/client/hud/hud.css'), screens = read('src/client/screens.css');
const selectors = (css: string): string[] => [...css.matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].split(',').map(s => s.trim()));

test('a style of the screens never reaches the buttons and cards of the match', () => {
  const used = new Set(selectors(hud).flatMap(s => [...s.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1])));
  const clash = selectors(screens).filter(s => /^\.[\w-]+$/.test(s) && used.has(s.slice(1)));
  expect(clash).toEqual([]);
});

test('every animation has its own name', () => {
  const names = [...(hud + screens).matchAll(/@keyframes ([\w-]+)/g)].map(m => m[1]);
  expect(names).toEqual([...new Set(names)]);
});
