import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('container startup preserves persistent data', () => {
  it.each([false, true])('does not replace a small database or journals (marker=%s)', marker => {
    const dir = mkdtempSync(join(tmpdir(), 'luminus-start-'));
    try {
      mkdirSync(join(dir, 'data'));
      mkdirSync(join(dir, 'dist-server/server'), { recursive: true });
      writeFileSync(join(dir, 'dist-server/server/index.js'), '');
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      writeFileSync(join(dir, 'docker-start.mjs'), readFileSync(resolve('scripts/docker-start.mjs')));
      writeFileSync(join(dir, 'initial-pghl.db'), 'old bundled database');
      for (const suffix of ['', '-wal', '-shm', '-journal']) writeFileSync(join(dir, `data/pghl.db${suffix}`), `current${suffix}`);
      if (marker) writeFileSync(join(dir, 'data/.luminus_seeded_v3'), 'old');
      // Exercise startup without root ownership changes, including on Linux CI.
      writeFileSync(join(dir, 'run.mjs'), "process.getuid = () => 1000; await import('./docker-start.mjs');");
      execFileSync(process.execPath, ['run.mjs'], { cwd: dir, env: { ...process.env, PGHL_DATA_DIR: join(dir, 'data') } });
      for (const suffix of ['', '-wal', '-shm', '-journal']) expect(readFileSync(join(dir, `data/pghl.db${suffix}`), 'utf8')).toBe(`current${suffix}`);
      expect(existsSync(join(dir, 'data/.luminus_seeded_v3'))).toBe(marker);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
