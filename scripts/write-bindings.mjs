// Regenera src/shared/api/bindings.ts a partir dos tipos Rust.
import { spawnSync } from 'node:child_process';

const result = spawnSync('cargo', ['test', '-p', 'enredo', '--lib', 'bindings_are_up_to_date'], {
  stdio: 'inherit',
  env: { ...process.env, ENREDO_WRITE_BINDINGS: '1' },
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
