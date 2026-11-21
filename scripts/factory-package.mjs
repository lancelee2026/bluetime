import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateListing } from './lib/listing.mjs';
import {
  appRoot,
  buildRoot,
  buildFingerprint,
  exists,
  factoryRoot,
  getAppMeta,
  readFactoryConfig,
  readJson,
  requireSlug,
  writeJson,
} from './lib/factory.mjs';

const slug = requireSlug();
const meta = await getAppMeta(slug);
const listingAsset = await validateListing(meta, appRoot(slug));
if (typeof meta.social?.postNote !== 'boolean') {
  throw new Error('app.json 必须把 social.postNote 明确设为 true 或 false，不能保留模板待决定状态');
}
if (meta.social.postNote === false && !meta.social.reason) {
  throw new Error('不使用 postNote 时必须在 app.json social.reason 说明原因');
}
const config = await readFactoryConfig();
const qaRoot = resolve(factoryRoot, 'dist/qa', slug);
const qa = await readJson(resolve(qaRoot, 'qa-report.json'));
if (!qa.pass) throw new Error('QA 未通过，拒绝打包');
const visualPath = resolve(appRoot(slug), 'visual-regression/reports/latest.json');
if (!await exists(visualPath)) throw new Error('缺少 Visual Check，拒绝打包');
const visual = await readJson(visualPath);
if (visual.status === 'FAIL') throw new Error('Visual Check 失败，拒绝打包');
const fingerprint = await buildFingerprint(slug);
if (qa.buildFingerprint !== fingerprint || visual.buildFingerprint !== fingerprint) {
  throw new Error('QA/截图不属于当前构建，拒绝复用旧报告；请重新运行 factory:run');
}

const releaseRoot = resolve(factoryRoot, config.release_root, slug, meta.version);
await rm(releaseRoot, { recursive: true, force: true });
await mkdir(resolve(releaseRoot, 'screenshots'), { recursive: true });
await mkdir(resolve(releaseRoot, 'listing'), { recursive: true });
await writeFile(resolve(releaseRoot, listingAsset.record.icon), listingAsset.bytes);
await writeJson(resolve(releaseRoot, 'listing.json'), listingAsset.record);
const zipPath = resolve(releaseRoot, 'upload.zip');
const zipped = spawnSync('/usr/bin/zip', ['-X', '-q', '-r', zipPath, '.'], { cwd: buildRoot(slug), encoding: 'utf8' });
if (zipped.status !== 0) throw new Error(`zip 失败: ${zipped.stderr || zipped.stdout}`);
const listing = spawnSync('/usr/bin/unzip', ['-Z1', zipPath], { encoding: 'utf8' });
if (listing.status !== 0) throw new Error(`ZIP 结构读取失败: ${listing.stderr || listing.stdout}`);
const zipEntries = listing.stdout.trim().split('\n').filter(Boolean);
if (!zipEntries.includes('index.html')) throw new Error('ZIP 根目录缺少 index.html');
if (zipEntries.some((entry) => entry.startsWith(`${slug}/`) || entry.startsWith('dist/'))) {
  throw new Error('ZIP 多包了一层目录');
}

await cp(resolve(appRoot(slug), 'visual-regression/current'), resolve(releaseRoot, 'screenshots'), { recursive: true });
await cp(resolve(qaRoot, 'QA_REPORT.md'), resolve(releaseRoot, 'QA_REPORT.md'));
await cp(resolve(qaRoot, 'offline-audit.json'), resolve(releaseRoot, 'offline-audit.json'));
await cp(resolve(appRoot(slug), 'visual-regression/reports/latest.md'), resolve(releaseRoot, 'VISUAL_REPORT.md'));
const zipBytes = await readFile(zipPath);
if (zipBytes.length > config.platform_max_zip_size_mb * 1024 * 1024) {
  throw new Error(`ZIP 超过 ${config.platform_max_zip_size_mb}MB 平台上限`);
}
const uploadSha256 = createHash('sha256').update(zipBytes).digest('hex');
const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: factoryRoot, encoding: 'utf8' });
const manifest = {
  slug,
  title: meta.title,
  listing: listingAsset.record,
  version: meta.version,
  plan: await exists(resolve(factoryRoot, 'plans/shipped', `${slug}.PLAN.md`))
    ? `plans/shipped/${slug}.PLAN.md`
    : `plans/queue/${slug}.PLAN.md`,
  template: meta.template,
  components: meta.components,
  social: meta.social ?? { postNote: false },
  build_commit: git.status === 0 ? git.stdout.trim() : null,
  qa: 'pass',
  visual: visual.status.toLowerCase(),
  upload_sha256: uploadSha256,
  upload_bytes: zipBytes.length,
  created_at: new Date().toISOString(),
};
await writeJson(resolve(releaseRoot, 'manifest.json'), manifest);
await writeJson(resolve(releaseRoot, 'provenance.json'), meta.provenance ?? { assets: [] });
await writeFile(resolve(releaseRoot, 'RELEASE.md'), `# ${meta.title} ${meta.version}\n\n- Browser QA: PASS\n- Visual check: ${visual.status}\n- SHA-256: \`${uploadSha256}\`\n- Human gate: title/first screen, 3-second comprehension, 30-second feedback, screenshot desire, IP/obvious defect.\n`);
console.log(`✓ Package: dist/releases/${slug}/${meta.version}/upload.zip`);
