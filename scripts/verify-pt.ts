import assert from 'node:assert/strict';
import { pickLocale as serverPick } from '../server/modules/language.js';

// Browser modules use bundler resolution and are executed here through the tsx loader.
type Namespace = string;
type Catalog = Record<string, string | Record<string, string>>;
const registryPath = '../web/src/i18n/registry.ts';
const browserPath = '../web/src/i18n/index.ts';
const { CATALOGS } = await import(registryPath) as { CATALOGS: Record<'en' | 'pt', Record<string, () => Promise<{ default: Catalog }>>> };
const { fmtMoney, initialLocale, intlLocale, pickLocale, setLocale, tr } = await import(browserPath);

const placeholders = (value: string) => [...value.matchAll(/\{[^{}]*\}/g)].map(m => m[0]).sort();
let entries = 0;
for (const namespace of Object.keys(CATALOGS.en) as Namespace[]) {
  const english = (await CATALOGS.en[namespace]!()).default;
  const portuguese = (await CATALOGS.pt[namespace]!()).default;
  assert.deepEqual(Object.keys(portuguese).sort(), Object.keys(english).sort(), namespace);
  for (const [key, source] of Object.entries(english)) {
    const translated = portuguese[key];
    assert.equal(typeof translated, typeof source, `${namespace}: ${key}`);
    if (typeof source === 'string') {
      assert.equal(typeof translated, 'string');
      assert.deepEqual(placeholders(translated as string), placeholders(source), `${namespace}: ${key}`);
      assert.ok((translated as string).trim().length, `${namespace}: ${key}`);
    } else {
      assert.ok(typeof translated === 'object' && translated.other);
      for (const [form, value] of Object.entries(source)) {
        assert.deepEqual(placeholders((translated as Record<string, string>)[form]), placeholders(value!), `${namespace}: ${key}/${form}`);
      }
    }
    entries++;
  }
}
assert.equal(initialLocale(), 'pt');
assert.equal(pickLocale(['pt-BR', 'en']), 'pt');
assert.equal(serverPick('pt-BR,pt;q=0.9,en;q=0.8'), 'pt');
await setLocale('pt', { remember: false, also: ['shell', 'pm'] });
assert.equal(tr('shell')('Boards'), 'Quadros');
assert.equal(tr('shell')('Tickets'), 'Chamados');
assert.equal(tr('pm')('Meine Aufgaben'), 'Minhas tarefas');
assert.equal(intlLocale(), 'pt-BR');
assert.ok(fmtMoney(123456, 'BRL').includes('1.234,56'));
assert.ok(tr('pm').plural(2, { one: '{n} Aufgabe', other: '{n} Aufgaben' }).includes('2'));
console.log(`Português validado: ${Object.keys(CATALOGS.pt).length} catálogos, ${entries} entradas; placeholders, plurais, preferência e formatação.`);
