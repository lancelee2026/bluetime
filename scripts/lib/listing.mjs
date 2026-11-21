import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';

export async function validateListing(meta, root) {
  const fail = (message) => { throw new Error(`上架三件套：${message}`); };
  for (const [label, value] of [['名称', meta.title], ['简介', meta.listing?.description]]) {
    if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 14 || /\{\{|\}\}/.test(value)) {
      fail(`${label}须为非空、无首尾空白且不超过 14 的正式文案`);
    }
  }
  const { icon, iconSource } = meta.listing;
  if (typeof iconSource !== 'string' || !iconSource.trim()) fail('缺少图标来源或原创说明');
  if (typeof icon !== 'string' || !icon || isAbsolute(icon)) fail('须提供 app 内的图标相对路径');
  const base = await realpath(root);
  const path = await realpath(resolve(base, icon)).catch(() => fail('图标文件不存在'));
  const rel = relative(base, path);
  if (rel.startsWith('..') || isAbsolute(rel)) fail('图标不得越出 app 目录');
  const info = await stat(path);
  if (!info.isFile() || !info.size || info.size > 5_000_000) fail('图标须为不超过 5 MB 的非空文件');
  const extension = extname(path).toLowerCase();
  const bytes = await readFile(path);
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!(extension === '.png' && png) && !(['.jpg', '.jpeg'].includes(extension) && jpeg)) fail('图标须为签名匹配的 PNG/JPG/JPEG');
  return { path, bytes, record: { name: meta.title, description: meta.listing.description, icon: `listing/icon${extension}`, iconSource } };
}
