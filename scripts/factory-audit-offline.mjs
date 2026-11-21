import { access, readFile, stat } from 'node:fs/promises';
import { extname, relative, resolve } from 'node:path';
import { buildRoot, factoryRoot, requireSlug, walk, writeJson } from './lib/factory.mjs';

const slug = requireSlug();
const output = buildRoot(slug);
const files = await walk(output);
const errors = [];
const warnings = [];
const allowed = new Set(['.html', '.css', '.js', '.json', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.woff', '.woff2']);

for (const file of files) {
  const path = relative(output, file);
  if (!allowed.has(extname(path).toLowerCase())) errors.push(`工厂未审核的文件类型: ${path}`);
  if (path.includes('node_modules') || path.includes('.git') || path.endsWith('.map') || path.endsWith('.DS_Store')) {
    errors.push(`禁止打包的文件: ${path}`);
  }
}

const entry = resolve(output, 'index.html');
await access(entry).catch(() => errors.push('index.html 不在产物根目录'));
const html = await readFile(entry, 'utf8');
const codeFiles = files.filter((file) => ['.html', '.css', '.js'].includes(extname(file).toLowerCase()));
const allCode = (await Promise.all(codeFiles.map((file) => readFile(file, 'utf8')))).join('\n');
const resourceCode = (await Promise.all(codeFiles.filter((file) => extname(file) !== '.js').map((file) => readFile(file, 'utf8')))).join('\n');

const checks = [
  ['DOCTYPE', /<!doctype html>/i, true, html],
  ['lang=zh-CN', /<html\s+lang=["']zh-CN["']/i, true, html],
  ['charset=UTF-8', /charset=["']?UTF-8/i, true, html],
  ['viewport width', /width=device-width/i, true, html],
  ['viewport-fit=cover', /viewport-fit=cover/i, true, html],
  ['内联脚本', /<script(?![^>]*\bsrc=)[^>]*>/i, false, html],
  ['行内事件', /\son[a-z]+\s*=/i, false, html],
  ['module 脚本', /<script[^>]*\btype=["']module["']/i, false, html],
  ['外部资源 URL', /(?:src|href)=["']https?:\/\/|url\(\s*["']?https?:\/\//i, false, resourceCode],
  ['绝对资源路径', /(?:src|href)=["']\//i, false, resourceCode],
  ['iframe/object', /<(?:iframe|object)\b/i, false, html],
  ['javascript URI', /javascript\s*:/i, false, allCode],
  ['eval/new Function', /\beval\s*\(|new\s+Function\s*\(/, false, allCode],
  ['WebAssembly', /\bWebAssembly\s*\./, false, allCode],
  ['网络请求 API', /\bfetch\s*\(|\bXMLHttpRequest\b|\b(?:WebSocket|EventSource|RTCPeerConnection)\b/, false, allCode],
  ['Worker/serviceWorker', /\b(?:SharedWorker|Worker)\s*\(|navigator\.serviceWorker/, false, allCode],
  ['定位/剪贴板', /navigator\.(?:geolocation|clipboard)|document\.execCommand\s*\(/, false, allCode],
  ['硬件/设备能力', /navigator\.(?:bluetooth|usb|hid|serial|getBattery|connection|credentials|locks)|DeviceMotionEvent|DeviceOrientationEvent/, false, allCode],
  ['传感器', /new\s+(?:Accelerometer|Gyroscope|Magnetometer)\s*\(/, false, allCode],
  ['全屏/持久存储', /requestFullscreen\s*\(|navigator\.storage\.persist/, false, allCode],
  ['外跳能力', /window\.(?:open|prompt)\s*\(|target=["']_blank["']|<a\b[^>]*\bdownload\b/i, false, allCode],
  ['站外 location 跳转', /location\.(?:href\s*=|assign\s*\()/, false, allCode],
];
for (const [label, pattern, required, target] of checks) {
  const matched = pattern.test(target);
  if ((required && !matched) || (!required && matched)) errors.push(`${label} 校验失败`);
}

for (const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/gi)) {
  const reference = match[1];
  if (reference.startsWith('data:') || reference.startsWith('blob:') || reference.startsWith('#')) continue;
  await access(resolve(output, reference.replace(/^\.\//, ''))).catch(() => errors.push(`缺少引用资源: ${reference}`));
}

const totalBytes = (await Promise.all(files.map((file) => stat(file)))).reduce((sum, item) => sum + item.size, 0);
warnings.push('静态审计无法替代小红书 PC 模拟器与真机上传验收；平台文件数上限仍未知。');
const report = { slug, pass: errors.length === 0, files: files.length, totalBytes, errors, warnings };
await writeJson(resolve(factoryRoot, 'dist/qa', slug, 'offline-audit.json'), report);
if (errors.length) {
  console.error(errors.map((error) => `✗ ${error}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(`✓ Offline static audit: ${files.length} files, ${(totalBytes / 1024).toFixed(1)} KiB`);
}
