import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { scanDisplayText } from './luminus-localization.js';

// Browser catalogs use bundler resolution. Load them through tsx without making the NodeNext tools project own web code.
const registryPath = '../web/src/i18n/registry.ts';
const { CATALOGS } = await import(registryPath) as { CATALOGS: { pt: Record<string, () => Promise<{ default: Record<string, string | { other: string }> }>> } };

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? walk(path) : /\.tsx?$/.test(path) && !path.endsWith('.d.ts') ? [path] : [];
});
const found = new Map<string, Set<string>>();
let count = 0;
for (const root of ['web/src', 'server']) for (const file of walk(root)) {
  if (file.replace(/\\/g, '/').includes('/i18n/')) continue;
  const { texts } = scanDisplayText(readFileSync(file, 'utf8'), file, root === 'server');
  for (const text of texts) {
    const key = text.text.trim();
    if (!key) continue;
    if (!found.has(key)) found.set(key, new Set());
    found.get(key)!.add(relative('.', file).replace(/\\/g, '/'));
    count++;
  }
}
const records = [...found].map(([text, files]) => ({ text, files: [...files] }));
writeFileSync('../contexto/legacy-source-texts.json', JSON.stringify(records, null, 2));
const seed: Record<string, string> = {};
for (const load of Object.values(CATALOGS.pt)) {
  const catalog = (await load!()).default;
  for (const [key, value] of Object.entries(catalog)) if (typeof value === 'string') seed[key.trim()] ??= value.trim();
}
writeFileSync('../contexto/legacy-pt-seed.json', JSON.stringify(seed, null, 2));
console.log(JSON.stringify({ unique: found.size, occurrences: count }));
