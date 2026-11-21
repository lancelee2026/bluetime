import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserLaunchOptions, factoryRoot } from '../../../../scripts/lib/factory.mjs';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';

const evidence = resolve(factoryRoot, 'apps/blue-hour/studies/reef-canyon/evidence');
const browser = await chromium.launch(await browserLaunchOptions());
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 } });
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text()); });
  page.on('request', r => { if (new URL(r.url()).hostname !== '127.0.0.1') requests.push(r.url()); });
  // Faster simulation for long-distance regression. Rendering and keyboard input remain real.
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => request(t => callback(t * 3));
  });
  await page.goto(process.env.REEF_URL || 'http://127.0.0.1:8772/');
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const read = () => page.evaluate(() => ({ ...document.body.dataset }));
  const entry = await read();
  await page.screenshot({ path: resolve(evidence, 'open-entry.png') });
  const rise = async () => {
    await page.keyboard.down('e');
    try {
      await page.waitForFunction(() => Number(document.body.dataset.position.split(',')[1]) > 9.12);
    } finally { await page.keyboard.up('e'); }
  };
  await rise();
  const swim = async (key, axis, boundary) => {
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(([axis, boundary]) => {
        const n = Number(document.body.dataset.position.split(',')[axis]);
        return boundary > 0 ? n > boundary : n < boundary;
      }, [axis, boundary], { timeout: 75000 });
    } finally { await page.keyboard.up(key); }
    const state = await read();
    assert(Number(state.oceanTiles) <= 49);
    assert(Number(state.clearance) <= .001);
    return state;
  };
  const south = await swim('w', 2, -116);
  const east = await swim('d', 0, 55);
  const descend = async () => {
    await page.keyboard.down('q');
    try {
      await page.waitForFunction(() => Number(document.body.dataset.position.split(',')[1]) < -9);
    } finally { await page.keyboard.up('q'); }
    await page.waitForFunction(() => Number(document.body.dataset.oceanQueued) === 0);
    const state = await read();
    assert(Number(state.schools)>0,'open water has schools at this sector');
    return state;
  };
  const far = await descend();
  await page.screenshot({ path: resolve(evidence, 'open-far.png') });
  const reset = async () => {
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.ready === 'true');
    assert.equal((await read()).position, entry.position);
  };
  await reset();
  await rise();
  await swim('a',0,-42);
  const west = await descend();
  await reset();
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  const result = { pass: true, scope: 'Real desktop WebGL and keyboard. RAF timestamps accelerated 3× for long-distance travel. Independent unit-scale sector tests elsewhere.', entry, south, east, far, west, returned: await read() };
  await writeFile(resolve(evidence, 'open-water-checks.json'), JSON.stringify(result, null, 2));
  console.log({ pass: true, south: south.position, east: east.position, far: far.position, west: west.position, tiles: far.oceanTiles, triangles: entry.triangles });
} finally { await browser.close(); }
