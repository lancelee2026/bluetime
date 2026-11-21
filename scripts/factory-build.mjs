import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'vite';
import { appRoot, buildRoot, exists, factoryRoot, requireSlug } from './lib/factory.mjs';

const slug = requireSlug();
const source = appRoot(slug);
const output = buildRoot(slug);
const entry = resolve(source, 'src/main.ts');
const shell = resolve(source, 'xhs/index.html');

if (!await exists(entry) || !await exists(shell)) {
  throw new Error(`项目 ${slug} 缺少 src/main.ts 或 xhs/index.html`);
}

const typecheck = spawnSync(resolve(factoryRoot, 'node_modules/.bin/tsc'), ['--noEmit'], { cwd: factoryRoot, encoding: 'utf8' });
if (typecheck.status !== 0) throw new Error(`TypeScript 校验失败:\n${typecheck.stdout}${typecheck.stderr}`);

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await build({
  configFile: false,
  root: source,
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: output,
    emptyOutDir: false,
    target: 'chrome61',
    cssTarget: 'chrome61',
    minify: 'esbuild',
    cssCodeSplit: false,
    lib: {
      entry,
      name: slug.replace(/-([a-z])/g, (_, char) => char.toUpperCase()),
      formats: ['iife'],
      fileName: () => 'assets/app.js',
    },
    rollupOptions: {
      output: {
        assetFileNames: (asset) => asset.names.some((name) => name.endsWith('.css'))
          ? 'assets/style.css'
          : 'assets/[name][extname]',
      },
    },
  },
});
await cp(shell, resolve(output, 'index.html'));
const publicDir = resolve(source, 'public');
if (await exists(publicDir)) await cp(publicDir, output, { recursive: true });
console.log(`✓ Build: dist/apps/${slug}`);
