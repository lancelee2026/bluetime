import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import {
  appRoot,
  browserLaunchOptions,
  buildRoot,
  buildFingerprint,
  configuredViewports,
  exists,
  factoryRoot,
  loadScenario,
  readFactoryConfig,
  requireSlug,
  serveDirectory,
  writeJson,
} from './lib/factory.mjs';

const slug = requireSlug();
const currentRoot = resolve(appRoot(slug), 'visual-regression/current');
const diffRoot = resolve(appRoot(slug), 'visual-regression/diff');
const reportRoot = resolve(appRoot(slug), 'visual-regression/reports');
await rm(currentRoot, { recursive: true, force: true });
await rm(diffRoot, { recursive: true, force: true });
await mkdir(currentRoot, { recursive: true });
await mkdir(diffRoot, { recursive: true });
await mkdir(reportRoot, { recursive: true });

const server = await serveDirectory(buildRoot(slug));
const browser = await chromium.launch(await browserLaunchOptions());
const runFullLoop = await loadScenario(slug);
const captured = [];
let capturedShareCards = false;
try {
  for (const viewport of await configuredViewports(slug)) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await runFullLoop(page, async (state) => {
      const name = `${viewport.name}-${state}.png`;
      await page.screenshot({ path: resolve(currentRoot, name), fullPage: true, animations: 'disabled' });
      captured.push(name);
    });
    const postButton = page.locator('[data-qa="post-note"]');
    if (!capturedShareCards && await postButton.count() && await postButton.isVisible()) {
      await page.evaluate(() => {
        window.xhs = { miniTool: { postNote: async (options) => {
          window.__factoryPostNotePayload = options;
          return { errMsg: 'postNote:ok' };
        } } };
      });
      await postButton.click();
      await page.waitForFunction(() => document.querySelector('[data-qa="post-note-status"]')?.getAttribute('data-status') === 'opened');
      const dataUrls = await page.evaluate(() => window.__factoryPostNotePayload?.mediaInfo?.image_resources?.map(({ url }) => url) || []);
      for (let index = 0; index < dataUrls.length; index += 1) {
        const dataUrl = dataUrls[index];
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) continue;
        const name = index === 0 ? 'share-card.png' : `share-card-${index + 1}.png`;
        await writeFile(resolve(currentRoot, name), Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
        captured.push(name);
      }
      capturedShareCards = dataUrls.length > 0;
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

const referenceRoot = resolve(appRoot(slug), 'reference');
const referenceFiles = await exists(referenceRoot)
  ? (await readdir(referenceRoot)).filter((name) => name.endsWith('.png')).sort()
  : [];
const studyRoot = resolve(appRoot(slug), 'reference-study');
const studyFiles = await exists(studyRoot)
  ? (await readdir(studyRoot)).filter((name) => name.endsWith('.png')).sort()
  : [];
const comparisons = [];
let status = 'REVIEW';
let note = '没有参考图：已生成真实浏览器截图并完成结构 QA，最终视觉吸引力仍需人工快速扫视。';

if (referenceFiles.length) {
  const spec = resolve(appRoot(slug), 'docs/REFERENCE_SPEC.md');
  if (!await exists(spec)) throw new Error('存在参考图但缺少 docs/REFERENCE_SPEC.md，禁止跳过 Reference → Spec');
  const config = await readFactoryConfig();
  const threshold = config.visual.reference_mismatch_review_threshold;
  for (const name of referenceFiles) {
    const currentPath = resolve(currentRoot, name);
    if (!await exists(currentPath)) throw new Error(`参考图没有同名当前截图: ${name}`);
    const reference = PNG.sync.read(await readFile(resolve(referenceRoot, name)));
    const current = PNG.sync.read(await readFile(currentPath));
    if (reference.width !== current.width || reference.height !== current.height) {
      throw new Error(`${name} viewport 不一致: reference ${reference.width}x${reference.height}, current ${current.width}x${current.height}`);
    }
    const diff = new PNG({ width: reference.width, height: reference.height });
    const mismatchPixels = pixelmatch(reference.data, current.data, diff.data, reference.width, reference.height, { threshold: 0.1 });
    const mismatchRatio = mismatchPixels / (reference.width * reference.height);
    await writeFile(resolve(diffRoot, name), PNG.sync.write(diff));
    comparisons.push({ name, mismatchPixels, mismatchRatio, pass: mismatchRatio <= threshold });
  }
  status = comparisons.every((item) => item.pass) ? 'PASS' : 'FAIL';
  note = status === 'PASS' ? '所有提供的参考图均在当前差异阈值内。' : '差异超过阈值；必须修复后再打包。';
} else if (studyFiles.length) {
  const spec = resolve(appRoot(slug), 'docs/REFERENCE_SPEC.md');
  if (!await exists(spec)) throw new Error('存在结构参考图但缺少 docs/REFERENCE_SPEC.md，禁止跳过 Reference → Spec');
  note = `已登记 ${studyFiles.length} 张结构参考图并依 REFERENCE_SPEC 生成当前截图。参考与产品内容/尺寸不同，不使用无意义的像素相等度；结构 Diff 与真机仍为人工 REVIEW。`;
}

const report = { slug, status, captured: captured.sort(), referenceFiles, studyFiles, comparisons, note };
report.buildFingerprint = await buildFingerprint(slug);
await writeJson(resolve(reportRoot, 'latest.json'), report);
const markdown = [
  `# ${slug} Visual Check`, '',
  `Status: **${status}**`, '', note, '',
  `Captured: ${captured.length}`, '',
  ...(comparisons.length ? ['| Image | Mismatch | Result |', '|---|---:|---|', ...comparisons.map((item) => `| ${item.name} | ${(item.mismatchRatio * 100).toFixed(2)}% | ${item.pass ? 'PASS' : 'FAIL'} |`), ''] : []),
];
await writeFile(resolve(reportRoot, 'latest.md'), `${markdown.join('\n')}\n`);
console.log(`✓ Visual check: ${status}, ${captured.length} screenshots`);
if (status === 'FAIL') process.exitCode = 1;
