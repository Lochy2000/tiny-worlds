// screenshot.mjs: capture the feature screenshots in docs/screenshots/.
//
// Not run in CI and not part of the page. It needs Playwright and a
// local server, because ES modules do not load from file:// and
// GitHub Pages may not be switched on yet.
//
//   python3 -m http.server 8000        (from the repo root)
//   npm install playwright
//   npx playwright install chromium
//   node projects/small-planet/tools/screenshot.mjs
//
// Shots that need play are best effort. If one looks wrong, retake
// it by hand at 1280x800 and save over the same filename.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'docs', 'screenshots');
const url = process.env.SMALL_PLANET_URL ||
  'http://localhost:8000/projects/small-planet/';

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);

async function shot(name) {
  await page.screenshot({ path: join(outDir, name) });
  console.log('saved', name);
}
async function hold(key, ms) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

// 01: idle orbit, whole planet. No input yet, on purpose.
await shot('01-planet-overview.png');

// 02: first input takes the follow camera. Walk a little so the
// settlement and character are in frame.
await hold('KeyW', 1200);
await shot('02-settlement.png');

// 05: rain tool over the character.
await page.keyboard.press('Digit3');
await page.keyboard.press('KeyE');
await page.waitForTimeout(900);
await shot('05-tools.png');
await page.waitForTimeout(3800);

// 03: walk to water. Direction depends on the seed, so this tries
// a long walk and shoots whatever state results. Retake by hand if
// the boat is not in frame.
await hold('KeyW', 9000);
await shot('03-boat-sailing.png');

// 04: keep walking round to the night side.
await hold('KeyW', 14000);
await shot('04-night-side.png');

await browser.close();
console.log('done. Check each shot before uploading.');
