// Takes the picture a messenger shows with a shared link, public/convite.jpg, from the game's first screen.
//   npm run build:single && node tools/asset-pipeline/build-invite.mjs
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?manual=1&seed=1`);
await page.waitForFunction(() => window.game?.drawn?.triangles !== undefined);
await page.waitForTimeout(3000); await page.evaluate(() => window.game.step(20));
await page.addStyleTag({ content: '.home-buttons, .home-more, .home-corner, .home > button { display: none !important } .home-words { zoom: 1.75 }' });
await page.screenshot({ path: 'public/convite.jpg', type: 'jpeg', quality: 82 });
await browser.close();
