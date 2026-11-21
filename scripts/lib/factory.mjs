import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';

export const factoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function requireSlug(value = process.argv[2]) {
  if (!value || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw new Error('需要 kebab-case 项目标识，例如: bubble-bloom');
  }
  return value;
}

export function appRoot(slug) {
  return resolve(factoryRoot, 'apps', requireSlug(slug));
}

export function buildRoot(slug) {
  return resolve(factoryRoot, 'dist/apps', requireSlug(slug));
}

export async function buildFingerprint(slug) {
  const root = buildRoot(slug);
  const hash = createHash('sha256');
  for (const file of (await walk(root)).sort()) {
    hash.update(file.slice(root.length)); hash.update('\0'); hash.update(await readFile(file));
  }
  return hash.digest('hex');
}

export async function exists(path) {
  return access(path).then(() => true, () => false);
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

export async function readFactoryConfig() {
  return parse(await readFile(resolve(factoryRoot, 'factory.config.yaml'), 'utf8'));
}

export async function getAppMeta(slug) {
  return readJson(resolve(appRoot(slug), 'app.json'));
}

export async function walk(dir) {
  const output = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) output.push(...await walk(full));
    else output.push(full);
  }
  return output;
}

function mime(path) {
  return ({
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  })[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

export async function serveDirectory(root) {
  const canonicalRoot = `${resolve(root)}${sep}`;
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
      const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const full = normalize(resolve(root, requested));
      if (!full.startsWith(canonicalRoot)) {
        response.writeHead(403).end('Forbidden');
        return;
      }
      const info = await stat(full);
      const file = info.isDirectory() ? join(full, 'index.html') : full;
      response.writeHead(200, { 'content-type': mime(file), 'cache-control': 'no-store' });
      response.end(await readFile(file));
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise((resolveReady, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveReady);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('无法启动 QA 静态服务器');
  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () => new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose())),
  };
}

export async function loadScenario(slug) {
  const path = resolve(appRoot(slug), 'qa/scenario.mjs');
  const module = await import(`${pathToFileURL(path).href}?v=${Date.now()}`);
  if (typeof module.runFullLoop !== 'function') {
    throw new Error(`${path} 必须导出 runFullLoop(page, onState)`);
  }
  return module.runFullLoop;
}

export async function configuredViewports(slug) {
  if (slug) {
    const meta = await getAppMeta(slug);
    if (Array.isArray(meta.qa?.viewports) && meta.qa.viewports.length > 0) return meta.qa.viewports;
  }
  const config = await readFactoryConfig();
  return config.viewports;
}

export async function browserLaunchOptions() {
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  return await exists(chrome) ? { headless: true, executablePath: chrome } : { headless: true };
}
