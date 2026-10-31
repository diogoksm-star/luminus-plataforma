import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { localizeDisplaySource, scanDisplayText } from '../scripts/luminus-localization';

vi.mock('../web/src/i18n/legacy-pt', () => ({ LEGACY_PT: {
  Firmen: 'Empresas', Branche: 'Setor', 'Neuer Kunde': 'Novo cliente',
  'Aufgabe erstellen': 'Criar tarefa', 'Datei {__slot0} ist zu groß.': 'O arquivo {__slot0} é muito grande.',
  'Bitte wählen': 'Selecione', 'Aktiv & bereit': 'Ativo e pronto',
} }));

import { legacyDisplay, legacyText, serverText, setLocale } from '../web/src/i18n';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localizeCatalogResponse } from '../web/src/i18n/metadata';

describe('source display localization', () => {
  it('wraps source-authored headings, descriptions and placeholders, leaving inputs and record expressions intact', () => {
    const source = `const form = <div><h1>Firmen</h1><input placeholder="Neuer Kunde" value={record.name} onChange={v => save(v)} /><p>{record.description}</p></div>;`;
    const result = localizeDisplaySource(source, 'Companies.tsx', new Set(['Firmen', 'Neuer Kunde']));
    expect(result.count).toBe(2);
    expect(result.code).toContain('{__luminusText("Firmen")}');
    expect(result.code).toContain('placeholder={__luminusText("Neuer Kunde")}');
    expect(result.code).toContain('value={record.name}');
    expect(result.code).toContain('{record.description}');
    expect(result.code).toContain('onChange={v => save(v)}');
  });

  it('never changes API paths, object keys, comparisons, enum tuples or stored identifiers', () => {
    const source = `const query = ['sort', 'value']; const choices = [['customer', 'Neuer Kunde']]; const status = 'active'; const config = { key: 'Branche', name: 'Firmen', type: 'text', label: 'Branche' }; if (state === 'Firmen') api.post('/api/companies', {name: record.name});`;
    const result = localizeDisplaySource(source, 'Companies.tsx', new Set(['Firmen', 'Branche', 'Neuer Kunde', 'value']));
    expect(result.count).toBe(2);
    expect(result.code).toContain("['sort', 'value']");
    expect(result.code).toContain("key: 'Branche'");
    expect(result.code).toContain("name: 'Firmen'");
    expect(result.code).toContain("state === 'Firmen'");
    expect(result.code).toContain("api.post('/api/companies', {name: record.name})");
  });

  it('preserves template expressions and only substitutes static sentence text', () => {
    const source = 'const view = <p>{`Datei ${record.name} ist zu groß.`}</p>;';
    const result = localizeDisplaySource(source, 'Upload.tsx', new Set(['Datei {__slot0} ist zu groß.']));
    expect(result.count).toBe(1);
    expect(result.code).toContain('__luminusText("Datei {__slot0} ist zu groß.", { __slot0: (record.name) })');
    const output = ts.transpileModule(result.code, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
    expect(output.diagnostics).toEqual([]);
  });

  it('does not double-translate existing catalog calls or alter code examples', () => {
    const source = `const a = <><pre>Firmen</pre><CodeBox value="Firmen" /><p>{t('Firmen')}</p></>;`;
    expect(localizeDisplaySource(source, 'Guide.tsx', new Set(['Firmen'])).count).toBe(0);
  });

  it('decodes JSX entities and preserves significant inline spaces', () => {
    const source = '<span> Aktiv &amp; bereit </span>';
    const result = localizeDisplaySource(source, 'Status.tsx', new Set(['Aktiv & bereit']));
    expect(result.count).toBe(1);
    expect(result.code).toContain('__luminusText(" Aktiv & bereit ")');
  });

  it('translates labels on render even when their module loaded before Portuguese, preserving record names', async () => {
    await setLocale('de', { remember: false });
    const source = `const fields = [{ key: 'industry', label: 'Branche' }]; const record = { name: 'Firmen' }; function Page() { return <><h1>Firmen</h1><span>{fields[0].label}</span><b>{record.name}</b><pre>Firmen</pre></>; }`;
    const result = localizeDisplaySource(source, 'Companies.tsx', new Set(['Firmen', 'Branche']));
    const withoutImport = result.code.replace(/^import .*\n/, '');
    const js = ts.transpileModule(withoutImport, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
    const Page = new Function('React', '__luminusText', '__luminusDisplay', js + '; return Page;')(React, legacyText, legacyDisplay);
    await setLocale('pt', { remember: false });
    expect(renderToStaticMarkup(React.createElement(Page))).toBe('<h1>Empresas</h1><span>Setor</span><b>Firmen</b><pre>Firmen</pre>');
    await setLocale('de', { remember: false });
  });

  it('extracts backend display metadata and errors without exposing machine identifiers', () => {
    const source = `const field = { key: 'Firmen', name: 'company', label: 'Branche' }; throw bad('Bitte wählen');`;
    expect(scanDisplayText(source, 'schema.ts', true).texts.map(item => item.text)).toEqual(['Branche', 'Bitte wählen']);
  });
});

describe('Portuguese metadata and messages', () => {
  beforeAll(() => setLocale('pt', { remember: false }));
  afterAll(() => setLocale('de', { remember: false }));

  it('translates source labels with significant whitespace and preserves substitution values', () => {
    expect(legacyText(' Firmen ')).toBe(' Empresas ');
    expect(legacyText('Datei {__slot0} ist zu groß.', { __slot0: 'Arven & Ozare.pdf' })).toBe('O arquivo Arven & Ozare.pdf é muito grande.');
    expect(legacyText('Arven Travel')).toBe('Arven Travel');
  });

  it('matches dynamic backend messages safely, preserving punctuation and values', () => {
    expect(serverText('Datei pasta/[arquivo].pdf ist zu groß.')).toBe('O arquivo pasta/[arquivo].pdf é muito grande.');
    expect(serverText('Datei pasta/[arquivo].pdf ist zu groß!')).toBe('Datei pasta/[arquivo].pdf ist zu groß!');
  });

  it('localizes only built-in metadata, never values or user records', () => {
    const contacts = { name: 'Firmen', description: 'Branche', records: [{ title: 'Neuer Kunde' }] };
    expect(localizeCatalogResponse('/api/companies', contacts)).toBe(contacts);
    const catalog = { triggers: [{ key: 'task.created', name: 'Aufgabe erstellen', fields: [{ key: 'industry', label: 'Branche', value: 'Firmen' }] }] };
    const result = localizeCatalogResponse('/api/workflows/meta', catalog);
    expect(result.triggers[0]).toMatchObject({ key: 'task.created', name: 'Criar tarefa' });
    expect(result.triggers[0].fields[0]).toEqual({ key: 'industry', label: 'Setor', value: 'Firmen' });
    expect(catalog.triggers[0].name).toBe('Aufgabe erstellen');
  });

  it('preserves team names, settings and custom templates when localizing project metadata', () => {
    const team = [{ id: '123', name: 'Firmen', email: 'example@example.test' }];
    const settings = { name: 'Branche' };
    const data = localizeCatalogResponse('/api/pm/meta', { team, settings, priorities: [{ value: 1, label: 'Branche' }] });
    expect(data.team).toBe(team);
    expect(data.settings).toBe(settings);
    expect(data.priorities[0]).toEqual({ value: 1, label: 'Setor' });
    const custom = { id: 'mine', name: 'Neuer Kunde', builtin: false };
    const templates = localizeCatalogResponse('/api/pm/templates', { projects: [{ id: 'starter', name: 'Neuer Kunde', builtin: true }, custom] });
    expect(templates.projects[0].name).toBe('Novo cliente');
    expect(templates.projects[1]).toBe(custom);
  });
});
