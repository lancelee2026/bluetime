import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { validateListing } from './listing.mjs';

test('listing gate accepts complete material and rejects incomplete or unsafe inputs', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'factory-listing-'));
  const root = join(temp, 'app');
  await mkdir(root);
  try {
    const png = PNG.sync.write(new PNG({ width: 48, height: 48 }));
    await writeFile(join(root, 'icon.png'), png);
    const meta = { title: '戳掉今日烦恼', listing: { description: '戳破泡泡释放小烦恼', icon: 'icon.png', iconSource: '测试生成，不作为发布素材' } };
    const result = await validateListing(meta, root);
    assert.equal(result.record.icon, 'listing/icon.png');
    assert.deepEqual(result.bytes, png);
    for (const value of ['', 'a'.repeat(15), '{{TITLE}}', ' 名称']) {
      await assert.rejects(validateListing({ ...meta, title: value }, root), /名称/);
      await assert.rejects(validateListing({ ...meta, listing: { ...meta.listing, description: value } }, root), /简介/);
    }
    await assert.rejects(validateListing({ title: '旧项目' }, root), /简介/);
    for (const patch of [{ icon: '' }, { icon: 'absent.png' }, { iconSource: '' }, { icon: join(root, 'icon.png') }]) {
      await assert.rejects(validateListing({ ...meta, listing: { ...meta.listing, ...patch } }, root), /三件套/);
    }
    await writeFile(join(temp, 'outside.png'), png);
    await symlink(join(temp, 'outside.png'), join(root, 'link.png'));
    for (const icon of ['../outside.png', 'link.png']) {
      await assert.rejects(validateListing({ ...meta, listing: { ...meta.listing, icon } }, root), /越出/);
    }
    await writeFile(join(root, 'icon.png'), 'fake image');
    await assert.rejects(validateListing(meta, root), /签名/);
    await writeFile(join(root, 'icon.png'), Buffer.alloc(5_000_001));
    await assert.rejects(validateListing(meta, root), /5 MB/);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
