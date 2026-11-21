import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import {
  buildRoot,
  buildFingerprint,
  browserLaunchOptions,
  configuredViewports,
  factoryRoot,
  getAppMeta,
  loadScenario,
  requireSlug,
  serveDirectory,
  writeJson,
} from './lib/factory.mjs';

const slug = requireSlug();
const meta = await getAppMeta(slug);
const output = buildRoot(slug);
const qaRoot = resolve(factoryRoot, 'dist/qa', slug);
await mkdir(qaRoot, { recursive: true });
const server = await serveDirectory(output);
const browser = await chromium.launch(await browserLaunchOptions());
const runFullLoop = await loadScenario(slug);
const cases = [];
const capabilityFallback = { requested: meta.qa?.simulateMissingStorageAndAudio === true, pass: true, errors: [] };
const viewports = await configuredViewports(slug);
const minimumStageHeight = Number(meta.qa?.minimumStageHeight ?? 600);

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = [];
    const externalRequests = [];
    const social = { present: false, fallback: 'not-applicable', failure: 'not-applicable', bridgePayload: 'not-applicable' };
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1') await route.continue();
      else {
        externalRequests.push(route.request().url());
        await route.abort('blockedbyclient');
      }
    });

    try {
      await page.goto(server.url, { waitUntil: 'networkidle' });
      const initial = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        xhsTopInset: document.body.classList.contains('xhs-mini-tool')
          ? document.querySelector('[data-qa-state="start"]')?.getBoundingClientRect().top ?? 0
          : null,
        startHeight: document.querySelector('[data-qa-state="start"]')?.getBoundingClientRect().height ?? 0,
        visibleStates: [...document.querySelectorAll('[data-qa-state]')]
          .filter((element) => element.getBoundingClientRect().width > 0)
          .map((element) => element.dataset.qaState),
        missingTargets: [...document.querySelectorAll('button, [role="button"]')]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && (rect.width < 44 || rect.height < 44);
          })
          .map((element) => `${element.tagName.toLowerCase()}#${element.id || '(no-id)'}`),
      }));
      if (initial.overflow) errors.push('首屏存在横向溢出');
      if (initial.xhsTopInset !== null && initial.xhsTopInset < 54) errors.push(`小红书顶部工具栏占位不足: ${initial.xhsTopInset}px`);
      if (initial.startHeight < minimumStageHeight) errors.push(`首屏主舞台高度异常: ${initial.startHeight}px`);
      if (initial.visibleStates.length !== 1 || initial.visibleStates[0] !== 'start') {
        errors.push(`首屏状态隔离失败: ${initial.visibleStates.join(', ') || 'none'}`);
      }
      if (initial.missingTargets.length) errors.push(`触控目标小于 44px: ${initial.missingTargets.join(', ')}`);
      await runFullLoop(page, async () => undefined);
      await page.locator('[data-qa-state="result"]').waitFor({ state: 'visible' });
      const resultStates = await page.locator('[data-qa-state]:visible').count();
      if (resultStates !== 1) errors.push(`结果页同时存在 ${resultStates} 个可见状态`);
      const resultTopInset = await page.locator('[data-qa-state="result"]').evaluate((element) => element.getBoundingClientRect().top);
      if (initial.xhsTopInset !== null && resultTopInset < 54) errors.push(`结果页进入小红书顶部工具栏区域: ${resultTopInset}px`);
      const resultSmallTargets = await page.evaluate(() => [...document.querySelectorAll('button, [role="button"]')]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && (rect.width < 44 || rect.height < 44);
        })
        .map((element) => `${element.tagName.toLowerCase()}#${element.id || '(no-id)'}`));
      if (resultSmallTargets.length) errors.push(`结果页触控目标小于 44px: ${resultSmallTargets.join(', ')}`);

      const postButton = page.locator('[data-qa="post-note"]');
      if (await postButton.count() && await postButton.isVisible()) {
        social.present = true;
        await page.evaluate(() => { delete window.xhs; });
        await postButton.click();
        await page.waitForFunction(() => document.querySelector('[data-qa="post-note-status"]')?.getAttribute('data-status') === 'unavailable');
        social.fallback = 'pass';
        await page.evaluate(() => {
          window.xhs = { miniTool: { postNote: async () => { throw new Error('qa bridge failure'); } } };
        });
        await postButton.click();
        await page.waitForFunction(() => document.querySelector('[data-qa="post-note-status"]')?.getAttribute('data-status') === 'failed');
        social.failure = 'pass';
        await page.evaluate(() => {
          window.xhs = { miniTool: { postNote: async () => ({ errMsg: 'postNote:fail cancel' }) } };
        });
        await postButton.click();
        await page.waitForFunction(() => document.querySelector('[data-qa="post-note-status"]')?.getAttribute('data-status') === 'failed');
        await page.evaluate(() => {
          window.xhs = { miniTool: { postNote: async (options) => {
            window.__factoryPostNotePayload = options;
            return { errMsg: 'postNote:ok' };
          } } };
        });
        await postButton.click();
        await page.waitForFunction(() => document.querySelector('[data-qa="post-note-status"]')?.getAttribute('data-status') === 'opened');
        const payload = await page.evaluate(() => window.__factoryPostNotePayload);
        const images = payload?.mediaInfo?.image_resources;
        const expectedMediaCount = Number(meta.social?.expectedMediaCount || 0);
        const allImagesLocal = Array.isArray(images) && images.length > 0 && images.every(({ url }) => typeof url === 'string' && !/^https?:\/\//i.test(url));
        if (!payload || [...(payload.title ?? '')].length > 20 || [...(payload.content ?? '')].length > 1000 || !allImagesLocal || (expectedMediaCount && images.length !== expectedMediaCount)) {
          errors.push(`postNote payload 缺少合规标题、正文或 ${expectedMediaCount || '规定数量的'} 张本地结果图`);
          social.bridgePayload = 'fail';
        } else {
          social.bridgePayload = 'pass';
        }
        await page.evaluate(() => {
          window.__factoryPostNoteCalls = 0;
          window.xhs = { miniTool: { postNote: async () => {
            window.__factoryPostNoteCalls += 1;
            await new Promise((resolve) => setTimeout(resolve, 120));
            return { errMsg: 'postNote:ok' };
          } } };
          const button = document.querySelector('[data-qa="post-note"]');
          button.click();
          button.click();
        });
        await page.waitForFunction(() => document.querySelector('[data-qa="post-note-status"]')?.getAttribute('data-status') === 'opened');
        const postNoteCalls = await page.evaluate(() => window.__factoryPostNoteCalls);
        if (postNoteCalls !== 1 || await postButton.isDisabled()) errors.push(`postNote 连点防护失败: bridge calls=${postNoteCalls}`);
      } else if (meta.social?.postNote === true) {
        errors.push('app.json 声明 postNote=true，但结果页没有可见 data-qa="post-note" 入口');
      }
      if(meta.qa?.terminal === 'blackout') {
        await page.reload();
        await page.locator('[data-action="voice"]').first().click();
      } else if(meta.qa?.terminal === 'loop') {
        await page.reload();
        const workEntry = page.locator('[data-qa="start-story"]');
        if (await workEntry.count()) await workEntry.click();
        await page.clock.runFor(30000);
        await page.locator('[data-action="prologue-choice"][data-id="again"]').click();
        await page.clock.runFor(4000);
      } else await page.locator('[data-qa="retry"]').click();
      await page.locator('[data-qa-state="play"]').waitFor({ state: 'visible' });
      const retryChoice = page.locator('#choice-stage');
      if (await retryChoice.count() && /选择/.test(await page.locator('[data-qa="retry"]').textContent() || '') && !await retryChoice.isVisible()) {
        errors.push('“换一个选择”没有返回最终选择界面');
      }
      const retryStates = await page.locator('[data-qa-state]:visible').count();
      if (retryStates !== 1) errors.push(`重试后同时存在 ${retryStates} 个可见状态`);
      const retryTopInset = await page.locator('[data-qa-state="play"]').evaluate((element) => element.getBoundingClientRect().top);
      if (initial.xhsTopInset !== null && retryTopInset < 54) errors.push(`游戏页进入小红书顶部工具栏区域: ${retryTopInset}px`);
      const finalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      if (finalOverflow) errors.push('完整流程后存在横向溢出');
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    if (externalRequests.length) errors.push(`发现外部请求: ${externalRequests.join(', ')}`);
    cases.push({ viewport, pass: errors.length === 0, errors, externalRequests, social });
    await context.close();
  }
  if (capabilityFallback.requested) {
    const context = await browser.newContext({ viewport: viewports[0], deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('qa localStorage unavailable'); } });
      Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined });
      Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined });
      Object.defineProperty(Array.prototype, 'flatMap', { configurable: true, writable: true, value: undefined });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(server.url, { waitUntil: 'networkidle' });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await runFullLoop(page, async () => undefined);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    capabilityFallback.errors = errors;
    capabilityFallback.pass = errors.length === 0;
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

const pass = cases.every((item) => item.pass) && capabilityFallback.pass;
const report = { slug, pass, gates: ['real-build', 'external-network-blocked', 'console-clean', 'mobile-overflow', 'xhs-top-toolbar-inset', '44px-touch-targets', 'full-loop', 'chrome61-flatmap-absent', 'local-storage-and-audio-fallback', 'post-note-fallback-failure-and-payload', 'retry'], capabilityFallback, cases };
report.buildFingerprint = await buildFingerprint(slug);
await writeJson(resolve(qaRoot, 'qa-report.json'), report);
const lines = [
  `# ${slug} QA Report`,
  '',
  `Overall: **${pass ? 'PASS' : 'FAIL'}**`,
  '',
  '| Viewport | Result | Errors |',
  '|---|---|---|',
  ...cases.map((item) => `| ${item.viewport.name} | ${item.pass ? 'PASS' : 'FAIL'} | ${item.errors.join('; ') || 'None'} |`),
  '',
  `Capability fallback: **${capabilityFallback.pass ? 'PASS' : 'FAIL'}**${capabilityFallback.errors.length ? ` — ${capabilityFallback.errors.join('; ')}` : ''}`,
  '',
];
await writeFile(resolve(qaRoot, 'QA_REPORT.md'), `${lines.join('\n')}\n`);
if (!pass) {
  console.error(`✗ Browser QA failed: dist/qa/${slug}/QA_REPORT.md`);
  process.exitCode = 1;
} else {
  console.log(`✓ Browser QA: ${cases.length} mobile viewports, full loop + retry`);
}
