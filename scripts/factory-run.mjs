import { spawnSync } from 'node:child_process';
import { factoryRoot, requireSlug, appRoot, exists } from './lib/factory.mjs';
import { resolve } from 'node:path';

const slug = requireSlug();
const steps = [
  'factory-listing.mjs',
  'factory-build.mjs',
  'factory-audit-offline.mjs',
  'factory-qa.mjs',
  'factory-screenshot.mjs',
  'factory-package.mjs',
];
for (const step of steps) {
  if (step === 'factory-qa.mjs') {
    const projectChecks = resolve(appRoot(slug), 'qa/verify.mjs');
    if (await exists(projectChecks)) {
      const checks = spawnSync(process.execPath, [projectChecks], { cwd: factoryRoot, stdio: 'inherit' });
      if (checks.status !== 0) process.exit(checks.status ?? 1);
    }
  }
  const result = spawnSync(process.execPath, [`scripts/${step}`, slug], { cwd: factoryRoot, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log(`✓ Pipeline complete: ${slug}`);
