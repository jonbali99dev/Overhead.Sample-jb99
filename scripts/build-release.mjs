import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

function checkoutCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

const release = {
  commit: process.env.WORKERS_CI_COMMIT_SHA || checkoutCommit(),
  builtAt: new Date().toISOString()
};
writeFileSync(new URL('../public/deployment.js', import.meta.url),
  `export const deployment = ${JSON.stringify(release)};\n`);
