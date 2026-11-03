import { expect, it } from 'vitest';
import { databaseMount } from '../server/modules/backups';

it('distinguishes a dedicated data disk from the container filesystem and temporary mounts', () => {
  const root = '1 0 0:1 / / rw - overlay overlay rw';
  const disk = '2 1 8:1 / /data rw - ext4 /dev/disk rw';
  expect(databaseMount('/data/pghl.db', root).dedicated_mount).toBe(false);
  expect(databaseMount('/data/pghl.db', `${root}\n${disk}`)).toMatchObject({ dedicated_mount: true, mount_path: '/data', filesystem: 'ext4' });
  expect(databaseMount('/database/pghl.db', `${root}\n${disk}`).dedicated_mount).toBe(false);
  expect(databaseMount('/data/cache/pghl.db', `${root}\n${disk}\n3 2 0:3 / /data/cache rw - tmpfs tmpfs rw`).dedicated_mount).toBe(false);
});
