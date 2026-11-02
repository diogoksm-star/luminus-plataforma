/**
 * Container start (Docker image only): if started as root, hand the data folder to the unprivileged
 * "node" user (uid/gid 1000) – volumes and platform disks (Render, Railway, Coolify, bind mounts) are often
 * root-owned – then drop all privileges and start the server. Started with --user already? Then it just
 * starts the server. No shell, no extra packages.
 */
import { copyFileSync, existsSync, lchownSync, mkdirSync, readdirSync, statSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UID = 1000;
const GID = 1000;
const data = process.env.PGHL_DATA_DIR || '/data';

function chownTree(path) {
  lchownSync(path, UID, GID);
  const st = statSync(path, { throwIfNoEntry: false });
  if (st?.isDirectory()) for (const name of readdirSync(path)) chownTree(join(path, name));
}

function seedInitialDb() {
  const dbPath = join(data, 'pghl.db');
  const seededMarker = join(data, '.luminus_seeded_v3');

  let dbSize = 0;
  if (existsSync(dbPath)) {
    try {
      dbSize = statSync(dbPath).size;
    } catch {
      dbSize = 0;
    }
  }

  // Seed if marker doesn't exist, OR if pghl.db doesn't exist, OR if pghl.db is smaller than 2MB (empty default bootstrap)
  const needsSeed = !existsSync(seededMarker) || !existsSync(dbPath) || dbSize < 2000000;

  if (needsSeed && existsSync('./initial-pghl.db')) {
    console.log('[start] Seeding full Luminus database from initial-pghl.db ...');
    for (const ext of ['-wal', '-shm', '-journal']) {
      try {
        const extraFile = dbPath + ext;
        if (existsSync(extraFile)) {
          rmSync(extraFile, { force: true });
        }
      } catch (e) {
        console.warn(`[start] Note on removing ${ext}:`, e?.message);
      }
    }
    copyFileSync('./initial-pghl.db', dbPath);
    try {
      writeFileSync(seededMarker, new Date().toISOString(), 'utf-8');
    } catch (e) {
      console.warn('[start] Could not write seeded marker:', e?.message);
    }
    console.log('[start] Full Luminus database seeded successfully (' + statSync(dbPath).size + ' bytes).');
  }
}

if (typeof process.getuid === 'function' && process.getuid() === 0) {
  mkdirSync(data, { recursive: true });
  seedInitialDb();
  if (statSync(data).uid !== UID) {
    console.log(`[start] ${data} gehört nicht dem App-Nutzer – Rechte werden angepasst …`);
    chownTree(data);
  } else {
    chownTree(data);
  }
  process.setgroups([GID]);
  process.setgid(GID);
  process.setuid(UID);
} else {
  seedInitialDb();
}

await import('./dist-server/server/index.js');
