// What a phone needs to put the game on its home screen: an icon, a name and a whole screen.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const page = readFileSync('index.html', 'utf8');
/** Width, height and whether a PNG has see-through parts, from its header. */
function png(path: string): { size: string; clear: boolean } {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return { size: `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, clear: b[25] === 4 || b[25] === 6 };
}
const href = (rel: string): string => `public/${page.match(new RegExp(`rel="${rel}"[^>]*href="\\./([^"]+)"`))?.[1]}`;

test('an iPhone finds a solid 180 px icon, a name and leave to fill the screen', () => {
  expect(png(href('apple-touch-icon'))).toEqual({ size: '180x180', clear: false });
  expect(page).toMatch(/name="apple-mobile-web-app-title" content="Três Eras"/);
  expect(page).toMatch(/name="apple-mobile-web-app-capable" content="yes"/);
});

test('the manifest opens the game on its side, with icons of the sizes it says', () => {
  const m = JSON.parse(readFileSync(href('manifest'), 'utf8')) as { name: string; display: string; orientation: string; icons: { src: string; sizes: string; purpose?: string }[] };
  expect(m).toMatchObject({ name: 'Três Eras', display: 'fullscreen', orientation: 'landscape' });
  for (const i of m.icons) expect(png(`public/${i.src}`).size).toBe(i.sizes);
  expect(m.icons.map(i => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(m.icons.some(i => i.purpose === 'maskable')).toBe(true);
});

test('the link shows a picture and a few words in a message', () => {
  const said = (p: string): string => page.match(new RegExp(`property="og:${p}" content="([^"]+)"`))?.[1] ?? '';
  expect(said('title')).toContain('Três Eras'); expect(said('description').length).toBeGreaterThan(20);
  // Messengers only take a picture with a whole address, and not a heavy one.
  expect(said('image')).toMatch(/^https:\/\/.+\/convite\.jpg$/);
  const b = readFileSync('public/convite.jpg'); expect(b.length).toBeLessThan(300_000); expect(b.readUInt16BE(0)).toBe(0xffd8);
});
