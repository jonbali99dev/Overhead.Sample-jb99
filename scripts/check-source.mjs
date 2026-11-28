import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

for (const directory of ['lib', 'public', 'src']) {
  for (const file of readdirSync(directory).filter(name => name.endsWith('.js'))) {
    const { status, error } = spawnSync(process.execPath, ['--check', `${directory}/${file}`], { stdio: 'inherit' });
    if (error) throw error;
    if (status !== 0) process.exit(status ?? 1);
  }
}
