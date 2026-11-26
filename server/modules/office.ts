import type { App, Module } from '../core/app.js';
import { HttpError, bad, clampLimit, notFound, str, type Ctx, type RawResult } from '../core/http.js';
import { id, now } from '../core/util.js';
import { actorOf, type Actor } from '../services/collab-actor.js';
import { getContact } from '../services/contacts.js';
import { blankFile } from '../services/office-blank.js';
import { blobToken, bridgeScript, editorAsset, editorPage, editorStatus, readBlobToken, sandboxMode } from '../services/office-bridge.js';
import { engineStatus } from '../services/office-engine.js';
import { KINDS, LIMITS, LOCK_RENEW_MS, LOCK_TTL_MS, OFFICE_KINDS, cleanName, isEditable, isKind, kindOf, type OfficeKind } from '../services/office-model.js';
import { addVersion, assertWritable, blobsOf, getFile, getVersion, lockOf, maxFileBytes, quotaBytes, readVersion, removeBlobs, usedBytes, type FileRow } from '../services/office-store.js';
import { PUSH_KINDS } from './push.js';
import { accessibleSpaces, loadPage } from '../services/wiki-store.js';
import { areaAllowed } from '../services/canvas-cards.js';

/**
 * Office: documents, spreadsheets, presentations, PDFs, images, audios and archives per sub-account
 * (docs/office.md) – files with immutable versions, folders, and wiki links.
 */

const ext = (k: OfficeKind) => KINDS[k].ext;
/** Folders sorted the way people read them ("Áudios" before "Contratos"). */
const FOLDER_ORDER = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

/** A body with the file's bytes: raw (`application/octet-stream`, from the browser) or JSON `data` (base64 or a data: URL – API, MCP). */
export function bytesOf(ctx: Ctx): Buffer | null {
  if (ctx.rawBuffer) return ctx.rawBuffer;
  const raw = ctx.body?.data;
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw bad('data muss Base64-Text sein');
  const b64 = raw.replace(/^data:[\w/+.-]*;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw bad('data ist kein gültiges Base64');
  return Buffer.from(b64, 'base64');
}

/** A parameter from the JSON body or – for raw uploads – the query string. */
export const param = (ctx: Ctx, key: string): unknown => (ctx.rawBuffer ? (ctx.query.get(key) ?? undefined) : ctx.body?.[key]);

/** Links to a contact, deal or project of the same sub-account (empty string = remove the link). */
function links(app: App, ctx: Ctx, get: (k: string) => unknown): Partial<Pick<FileRow, 'contact_id' | 'deal_id' | 'project_id'>> {
  const out: Partial<Pick<FileRow, 'contact_id' | 'deal_id' | 'project_id'>> = {};
  const read = (k: string) => {
    const v = get(k);
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    if (typeof v !== 'string' || v.length > 64) throw bad(`${k} ist ungültig`);
    return v;
  };
  const c = read('contact_id');
  if (c !== undefined) {
    if (c && !getContact(app, ctx.locationId, c)) throw bad('Kontakt nicht gefunden');
    out.contact_id = c;
  }
  const d = read('deal_id');
  if (d !== undefined) {
    if (d && !app.db.get('SELECT id FROM opportunities WHERE id = ? AND location_id = ?', d, ctx.locationId)) throw bad('Deal nicht gefunden');
    out.deal_id = d;
  }
  const p = read('project_id');
  if (p !== undefined) {
    let ok = false;
    try {
      ok = !p || !!app.db.get('SELECT id FROM pm_projects WHERE id = ? AND location_id = ?', p, ctx.locationId);
    } catch {
      ok = false;
    }
    if (!ok) throw bad('Projekt nicht gefunden');
    out.project_id = p;
  }
  return out;
}

const disposition = (name: string, inline: boolean) => `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

/**
 * Headers for a file's bytes. Every answer has the checked type, nosniff and a CSP without scripts: a download stays fully
 * sandboxed; inline (preview in the page) lets the browser show what it can render itself – a PDF in its viewer (no
 * `sandbox`: Chrome refuses PDFs in a sandboxed document), images and audio as media – and only inside our own pages.
 */
function fileBody(file: FileRow, buf: Buffer, inline: boolean): RawResult {
  const mime = KINDS[file.kind]?.mime ?? 'application/octet-stream';
  const cat = KINDS[file.kind]?.category;
  let csp = "default-src 'none'; sandbox";
  if (inline) {
    if (cat === 'pdf') csp = "default-src 'none'; object-src 'self'; frame-ancestors 'self'";
    else if (cat === 'image' || cat === 'audio') csp = "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox";
    else csp = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox";
  }
  const text = file.kind === 'txt' || file.kind === 'md' || file.kind === 'csv';
  return {
    __raw: true,
    status: 200,
    headers: {
      'content-type': text ? `${mime}; charset=utf-8` : mime,
      'content-length': String(buf.length),
      'content-disposition': disposition(file.name, inline),
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': csp,
    },
    body: buf,
  };
}

/** Folder name as people type it: no path or control characters, at most 100 characters ('' = no folder). */
export function cleanFolder(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') throw bad('Nome de pasta inválido');
  return raw.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

/** Makes sure a folder exists for the sub-account (a file moved into a new folder name creates it). */
export function ensureFolder(app: App, locationId: string, name: string) {
  if (!name) return;
  const at = now();
  app.db.run('INSERT OR IGNORE INTO office_folders (id, location_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', id(), locationId, name, at, at);
}

/** A wiki page of the same sub-account (not in the trash) – or a clear error. '' / null = no link. */
export function wikiPageOf(app: App, ctx: Ctx, raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 64) throw bad('Página da Wiki inválida');
  let ok = false;
  try {
    ok = areaAllowed(app, ctx, '/api/wiki') && !!loadPage(app, ctx, raw).page;
  } catch {
    ok = false;
  }
  if (!ok) throw bad('Página da Wiki não encontrada nesta subconta');
  return raw;
}

function wikiTitle(app: App, ctx: Ctx, pageId: string | null | undefined): string | null {
  if (!pageId || !areaAllowed(app, ctx, '/api/wiki')) return null;
  try { return loadPage(app, ctx, pageId).page.title; } catch { return null; }
}

/** Creates a file with its first version. */
export function createFile(app: App, ctx: Ctx, input: { kind: OfficeKind; name: unknown; bytes: Buffer; links: Partial<FileRow>; folder?: string; wiki_page_id?: string | null; message: string }): FileRow {
  const actor = actorOf(app, ctx);
  const at = now();
  const file: FileRow = {
    id: id(),
    location_id: ctx.locationId,
    kind: input.kind,
    name: cleanName(input.name, input.kind),
    size: 0,
    version: 0,
    contact_id: input.links.contact_id ?? null,
    deal_id: input.links.deal_id ?? null,
    project_id: input.links.project_id ?? null,
    folder: cleanFolder(input.folder),
    wiki_page_id: wikiPageOf(app, ctx, input.wiki_page_id),
    created_by: actor.id,
    created_by_name: actor.name,
    updated_by_name: actor.name,
    created_at: at,
    updated_at: at,
  };
  app.db.tx(() => {
    ensureFolder(app, ctx.locationId, file.folder ?? '');
    app.db.insert('office_files', file as unknown as Record<string, unknown>);
    addVersion(app, file, input.bytes, actor, input.message);
  });
  return file;
}

/** Saves bytes as a new version (lock and base version checked). */
export function saveVersion(app: App, ctx: Ctx, file: FileRow, buf: Buffer, o: { actor?: Actor; message: string; baseVersion?: number | null; force?: boolean; restoredFrom?: number | null }) {
  const actor = o.actor ?? actorOf(app, ctx);
  assertWritable(app, file, actor);
  if (o.baseVersion && o.baseVersion !== file.version && !o.force) {
    throw new HttpError(409, `Seit dem Öffnen gibt es eine neuere Version (${file.version}, von ${file.updated_by_name || 'jemandem'}). Trotzdem als neue Version speichern?`, { current_version: file.version, updated_by: file.updated_by_name });
  }
  let v;
  app.db.tx(() => {
    v = addVersion(app, file, buf, actor, o.message, o.restoredFrom ?? null);
  });
  return v!;
}

export const fileOut = (app: App, f: FileRow & Record<string, unknown>) => {
  const lock = lockOf(app, f.id);
  return { ...f, label: KINDS[f.kind]?.label ?? f.kind, lock: lock ? { user_id: lock.user_id, user_name: lock.user_name, expires_at: lock.expires_at } : null };
};

export const officeModule: Module = {
  name: 'office',
  migrations: [
    [
      '001-init',
      `
      CREATE TABLE office_files (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0,
        contact_id TEXT REFERENCES contacts(id) ON DELETE CASCADE,
        deal_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
        project_id TEXT REFERENCES pm_projects(id) ON DELETE SET NULL,
        created_by TEXT, created_by_name TEXT NOT NULL DEFAULT '', updated_by_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE INDEX office_files_location ON office_files(location_id, updated_at);
      CREATE INDEX office_files_contact ON office_files(contact_id);
      CREATE INDEX office_files_deal ON office_files(deal_id);
      CREATE INDEX office_files_project ON office_files(project_id);
      CREATE TABLE office_versions (
        id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES office_files(id) ON DELETE CASCADE,
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        version INTEGER NOT NULL, blob TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
        author_id TEXT, author_name TEXT NOT NULL DEFAULT '', author_kind TEXT NOT NULL DEFAULT 'user',
        message TEXT NOT NULL DEFAULT '', restored_from INTEGER, created_at TEXT NOT NULL,
        UNIQUE (file_id, version)
      );
      CREATE INDEX office_versions_location ON office_versions(location_id);
      CREATE TRIGGER office_versions_immutable BEFORE UPDATE ON office_versions BEGIN SELECT RAISE(ABORT, 'Versionen sind unveränderlich – jede Änderung ist eine neue Version'); END;
      CREATE TABLE office_locks (
        file_id TEXT PRIMARY KEY REFERENCES office_files(id) ON DELETE CASCADE,
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE, user_name TEXT NOT NULL DEFAULT '',
        acquired_at TEXT NOT NULL, expires_at TEXT NOT NULL
      );
      CREATE TABLE office_comments (
        id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES office_files(id) ON DELETE CASCADE,
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        version INTEGER, parent_id TEXT, body TEXT NOT NULL, mentions TEXT NOT NULL DEFAULT '[]',
        author_id TEXT, author_name TEXT NOT NULL DEFAULT '', via TEXT NOT NULL DEFAULT '',
        resolved_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE INDEX office_comments_file ON office_comments(file_id, created_at);
      `,
    ],
    [
      '002-folders-and-wiki',
      `
      ALTER TABLE office_files ADD COLUMN folder TEXT NOT NULL DEFAULT '';
      ALTER TABLE office_files ADD COLUMN wiki_page_id TEXT REFERENCES wiki_pages(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS office_files_folder ON office_files(location_id, folder);
      CREATE INDEX IF NOT EXISTS office_files_wiki ON office_files(wiki_page_id);
      CREATE TABLE IF NOT EXISTS office_folders (
        id TEXT PRIMARY KEY,
        location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (location_id, name)
      );
      CREATE INDEX IF NOT EXISTS office_folders_loc ON office_folders(location_id, name);
      `,
    ],
  ],
  register(app) {
    const { db, router } = app;

    // Comments and mentions reach people as push/bell notices
    Object.assign(PUSH_KINDS, { office: { label: 'Kommentare und Erwähnungen in Office-Dateien', perm: 'office' } });

    // Raw uploads up to the file size limit
    const prevLimit = app.services.rawBodyLimit;
    app.services.rawBodyLimit = (method: string, path: string, req: any, cookies: Record<string, string>): number | undefined =>
      method === 'POST' && /^\/api\/office\/files(\/[A-Za-z0-9_-]{1,64}\/versions(\/convert)?)?$/.test(path) && String(req.headers['content-type'] ?? '').startsWith('application/octet-stream') && (cookies.pghl_session || req.headers.authorization)
        ? maxFileBytes() + 1024
        : prevLimit?.(method, path, req, cookies);
    app.services.bodyLimits = [
      ...(app.services.bodyLimits ?? []),
      { match: (m: string, p: string, req: any) => m === 'POST' && /^\/api\/office\/files(\/[A-Za-z0-9_-]{1,64}\/versions(\/convert)?)?$/.test(p) && String(req.headers['content-type'] ?? '').includes('json'), bytes: Math.ceil(maxFileBytes() * 1.4) + 64 * 1024 },
    ];

    // DSGVO: files of a contact go with it
    app.services.contactFiles = [
      ...(app.services.contactFiles ?? []),
      (_a: unknown, loc: string, cid: string) => blobsOf(app, db.all<{ id: string }>('SELECT id FROM office_files WHERE location_id = ? AND contact_id = ?', loc, cid).map((r) => r.id)),
    ];

    // --- status: what is installed, limits ---------------------------------------------------------------------------------
    router.get('/api/office/status', 'location', (ctx) => ({
      kinds: OFFICE_KINDS.map((k) => ({ kind: k, label: KINDS[k].label, one: KINDS[k].one, ext: ext(k), category: KINDS[k].category })),
      editors: editorStatus(),
      engines: engineStatus(),
      sandbox: sandboxMode(),
      lock_ttl_ms: LOCK_TTL_MS,
      lock_renew_ms: LOCK_RENEW_MS,
      limits: { max_bytes: maxFileBytes(), quota_bytes: quotaBytes(), used_bytes: usedBytes(app, ctx.locationId) },
    }));

    // --- folders ------------------------------------------------------------------------------------------------------------
    router.get('/api/office/folders', 'location', (ctx) => {
      return db.all<{ id: string; name: string; file_count: number; updated_at: string }>(
        `SELECT fd.id, fd.name, fd.updated_at,
                (SELECT COUNT(*) FROM office_files f WHERE f.location_id = fd.location_id AND f.folder = fd.name) AS file_count
         FROM office_folders fd
         WHERE fd.location_id = ?
         ORDER BY fd.name COLLATE NOCASE ASC`,
        ctx.locationId,
      ).sort((a, b) => FOLDER_ORDER.compare(a.name, b.name));
    });

    router.post('/api/office/folders', 'location', (ctx) => {
      const cleanFolderName = cleanFolder(ctx.body?.name);
      if (!cleanFolderName) throw bad('Digite um nome para a pasta');
      const at = now();
      const folderId = id();
      try {
        db.run('INSERT INTO office_folders (id, location_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', folderId, ctx.locationId, cleanFolderName, at, at);
      } catch (err: any) {
        if (err?.message?.includes('UNIQUE')) throw bad('Já existe uma pasta com este nome');
        throw err;
      }
      return { id: folderId, name: cleanFolderName, file_count: 0, updated_at: at };
    });

    router.patch('/api/office/folders/:id', 'location', (ctx) => {
      const folder = db.get<{ id: string; name: string }>('SELECT id, name FROM office_folders WHERE id = ? AND location_id = ?', ctx.params.id, ctx.locationId);
      if (!folder) throw notFound('Pasta não encontrada');
      const cleanFolderName = cleanFolder(ctx.body?.name);
      if (!cleanFolderName) throw bad('Digite um nome para a pasta');
      if (cleanFolderName === folder.name) return { id: folder.id, name: folder.name };
      if (db.get('SELECT id FROM office_folders WHERE location_id = ? AND name = ? AND id <> ?', ctx.locationId, cleanFolderName, folder.id)) throw bad('Já existe uma pasta com este nome');
      const at = now();
      db.tx(() => {
        db.run('UPDATE office_folders SET name = ?, updated_at = ? WHERE id = ? AND location_id = ?', cleanFolderName, at, folder.id, ctx.locationId);
        db.run('UPDATE office_files SET folder = ?, updated_at = ? WHERE location_id = ? AND folder = ?', cleanFolderName, at, ctx.locationId, folder.name);
      });
      return { id: folder.id, name: cleanFolderName };
    });

    router.delete('/api/office/folders/:id', 'location', (ctx) => {
      const folder = db.get<{ id: string; name: string }>('SELECT id, name FROM office_folders WHERE id = ? AND location_id = ?', ctx.params.id, ctx.locationId);
      if (!folder) throw notFound('Pasta não encontrada');
      db.tx(() => {
        db.run("UPDATE office_files SET folder = '' WHERE location_id = ? AND folder = ?", ctx.locationId, folder.name);
        db.run('DELETE FROM office_folders WHERE id = ? AND location_id = ?', folder.id, ctx.locationId);
      });
      return { ok: true, id: folder.id, name: folder.name };
    });

    // --- wiki pages ----------------------------------------------------------------------------------------------------------
    router.get('/api/office/wiki-pages', 'location', (ctx) => {
      try {
        if (!areaAllowed(app, ctx, '/api/wiki')) return [];
        const spaces = accessibleSpaces(app, ctx).map(({ space }) => space.id);
        if (!spaces.length) return [];
        return db.all<{ id: string; title: string; space_name: string }>(
          `SELECT p.id, p.title, COALESCE(s.name, '') AS space_name
           FROM wiki_pages p
           LEFT JOIN wiki_spaces s ON s.id = p.space_id
           WHERE p.location_id = ? AND p.trashed_at IS NULL AND p.space_id IN (${spaces.map(() => '?').join(',')})
           ORDER BY p.title COLLATE NOCASE ASC
           LIMIT 300`,
          ctx.locationId,
          ...spaces,
        );
      } catch {
        return [];
      }
    });

    // --- files -------------------------------------------------------------------------------------------------------------
    router.get('/api/office/files', 'location', (ctx) => {
      const where = ['f.location_id = ?'];
      const args: unknown[] = [ctx.locationId];
      const kind = ctx.query.get('kind');
      if (kind) {
        if (!isKind(kind)) throw bad('Unbekannte Art (docx, xlsx, pptx, pdf)');
        where.push('f.kind = ?');
        args.push(kind);
      }
      const cat = ctx.query.get('category');
      if (cat && cat !== 'all') {
        const matchingKinds = OFFICE_KINDS.filter((k) => KINDS[k].category === cat);
        if (matchingKinds.length) {
          where.push(`f.kind IN (${matchingKinds.map(() => '?').join(',')})`);
          args.push(...matchingKinds);
        }
      }
      const folder = ctx.query.get('folder');
      if (folder !== null && folder !== undefined) {
        if (folder === '__none__' || folder === 'none') {
          where.push("(f.folder IS NULL OR f.folder = '')");
        } else if (folder !== 'all' && folder !== '') {
          where.push('f.folder = ?');
          args.push(folder);
        }
      }
      const wikiPageId = ctx.query.get('wiki_page_id');
      if (wikiPageId) {
        where.push('f.wiki_page_id = ?');
        args.push(wikiPageId);
      }
      const q = (ctx.query.get('q') ?? '').trim().slice(0, 100);
      if (q) {
        where.push("f.name LIKE ? ESCAPE '\\'");
        args.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      }
      for (const k of ['contact_id', 'deal_id', 'project_id']) {
        const v = ctx.query.get(k);
        if (v) {
          where.push(`f.${k} = ?`);
          args.push(v.slice(0, 64));
        }
      }
      const limit = clampLimit(ctx.query.get('limit'), 100, LIMITS.listMax);
      const rows = db.all<FileRow & Record<string, unknown>>(
        `SELECT f.*, TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')) AS contact_name, o.name AS deal_name,
                wp.title AS wiki_page_title,
                (SELECT COUNT(*) FROM office_comments m WHERE m.file_id = f.id AND m.resolved_at IS NULL) AS open_comments
         FROM office_files f
         LEFT JOIN contacts c ON c.id = f.contact_id
         LEFT JOIN opportunities o ON o.id = f.deal_id
         LEFT JOIN wiki_pages wp ON wp.id = f.wiki_page_id
         WHERE ${where.join(' AND ')} ORDER BY f.updated_at DESC LIMIT ?`,
        ...(args as string[]),
        limit,
      );
      return rows.map((r) => ({ ...fileOut(app, r), wiki_page_title: wikiTitle(app, ctx, r.wiki_page_id) }));
    });

    /** Upload (raw body or JSON `data`) or a blank file of a kind (JSON `kind`, optional starting `text` / `rows`). */
    router.post('/api/office/files', 'location', (ctx) => {
      const buf = bytesOf(ctx);
      const name = param(ctx, 'name');
      const linked = links(app, ctx, (k) => param(ctx, k));
      const folder = cleanFolder(param(ctx, 'folder'));
      const wikiPageId = wikiPageOf(app, ctx, param(ctx, 'wiki_page_id'));
      if (name !== undefined && typeof name !== 'string') throw bad('name muss Text sein');
      if (typeof name === 'string' && name.length > 400) throw bad('Name ist zu lang');
      if (buf) {
        const claimed = param(ctx, 'kind');
        const kind = isKind(claimed) ? claimed : kindOf(param(ctx, 'mime'), name);
        if (!kind) throw bad('Tipo de arquivo não aceito. Envie PDF, documentos (DOCX, DOC, ODT, TXT, MD, RTF), planilhas (XLSX, XLS, ODS, CSV), apresentações (PPTX, PPT, ODP), imagens (PNG, JPG, GIF, WEBP), áudios (MP3, M4A, AAC, OGG, OPUS, WAV, WEBM) ou ZIP');
        return fileOut(app, createFile(app, ctx, { kind, name, bytes: buf, links: linked, folder, wiki_page_id: wikiPageId, message: 'Arquivo enviado' }) as FileRow & Record<string, unknown>);
      }
      const kind = param(ctx, 'kind');
      if (!isEditable(kind)) throw bad('Para criar um arquivo novo escolha docx, xlsx, pptx ou pdf (os outros tipos podem ser enviados)');
      const text = ctx.body?.text;
      if (text !== undefined && (typeof text !== 'string' || text.length > 200_000)) throw bad('text muss Text sein (höchstens 200.000 Zeichen)');
      const rows = ctx.body?.rows;
      if (rows !== undefined && (!Array.isArray(rows) || !rows.every((r: unknown) => Array.isArray(r)))) throw bad('rows muss eine Liste von Zeilen sein');
      const bytes = blankFile(kind, { text, rows });
      return fileOut(app, createFile(app, ctx, { kind, name, bytes, links: linked, folder, wiki_page_id: wikiPageId, message: 'Neu angelegt' }) as FileRow & Record<string, unknown>);
    });

    router.get('/api/office/files/:id', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      const versions = db.all('SELECT id, version, size, author_id, author_name, author_kind, message, restored_from, created_at FROM office_versions WHERE file_id = ? ORDER BY version DESC LIMIT 500', f.id);
      const contact = f.contact_id ? db.get<{ first_name: string; last_name: string }>('SELECT first_name, last_name FROM contacts WHERE id = ?', f.contact_id) : undefined;
      const deal = f.deal_id ? db.get<{ name: string }>('SELECT name FROM opportunities WHERE id = ?', f.deal_id) : undefined;
      let project: { name: string } | undefined;
      try {
        project = f.project_id ? db.get<{ name: string }>('SELECT name FROM pm_projects WHERE id = ?', f.project_id) : undefined;
      } catch {
        project = undefined;
      }
      return {
        ...fileOut(app, f as FileRow & Record<string, unknown>),
        contact_name: contact ? `${contact.first_name ?? ''} ${contact.last_name ?? ''}`.trim() : null,
        deal_name: deal?.name ?? null,
        project_name: project?.name ?? null,
        wiki_page_title: wikiTitle(app, ctx, f.wiki_page_id),
        open_comments: Number(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM office_comments WHERE file_id = ? AND resolved_at IS NULL', f.id)?.n ?? 0),
        versions,
        // the PDF editor fetches its file itself (?file=…) – without cookies, so through a short-lived signed link
        editor_file_url: f.kind === 'pdf' && f.version ? `/office/blob/${blobToken(app, ctx.locationId, f.id, f.version)}/${encodeURIComponent(f.name)}` : null,
      };
    });

    router.patch('/api/office/files/:id', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      const b = ctx.body ?? {};
      const patch: Record<string, unknown> = { ...links(app, ctx, (k) => b[k]) };
      if (b.name !== undefined) {
        if (typeof b.name !== 'string' || !b.name.trim()) throw bad('Name fehlt');
        if (b.name.length > 400) throw bad('Name ist zu lang');
        patch.name = cleanName(b.name, f.kind);
      }
      if (b.folder !== undefined) {
        patch.folder = cleanFolder(b.folder);
        ensureFolder(app, ctx.locationId, patch.folder as string);
      }
      if (b.wiki_page_id !== undefined) patch.wiki_page_id = wikiPageOf(app, ctx, b.wiki_page_id);
      if (!Object.keys(patch).length) return fileOut(app, f as FileRow & Record<string, unknown>);
      patch.updated_at = now();
      db.update('office_files', f.id, patch, ctx.locationId);
      return fileOut(app, getFile(app, ctx.locationId, f.id) as FileRow & Record<string, unknown>);
    });

    router.delete('/api/office/files/:id', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      assertWritable(app, f, actorOf(app, ctx));
      const blobs = blobsOf(app, [f.id]);
      db.run('DELETE FROM office_files WHERE id = ? AND location_id = ?', f.id, ctx.locationId);
      removeBlobs(blobs);
      return { ok: true, id: f.id, name: f.name };
    });

    // --- content ------------------------------------------------------------------------------------------------------------
    const versionParam = (ctx: Ctx): number | null => {
      const v = ctx.query.get('version');
      if (!v) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1) throw bad('version muss eine Versionsnummer sein');
      return n;
    };
    /** Download (audit log: "download" is an export). */
    router.get('/api/office/files/:id/download', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      return fileBody(f, readVersion(app, getVersion(app, f, versionParam(ctx))), false);
    });
    /** The bytes for the editor bridge or inline previews (PDF, image, audio, text). */
    router.get('/api/office/files/:id/raw', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      return fileBody(f, readVersion(app, getVersion(app, f, versionParam(ctx))), true);
    });
    /** The signed link of the PDF editor (public: the editor runs without HyperLevel's cookies). */
    router.get('/office/blob/:token/:name', 'public', (ctx) => {
      const t = readBlobToken(app, ctx.params.token);
      if (!t) throw notFound('Link abgelaufen');
      const f = db.get<FileRow>('SELECT * FROM office_files WHERE id = ? AND location_id = ?', t.fileId, t.locationId);
      if (!f) throw notFound();
      const r = fileBody(f, readVersion(app, getVersion(app, f, t.version)), true);
      r.headers['access-control-allow-origin'] = '*';
      r.headers['cross-origin-resource-policy'] = 'cross-origin';
      return r;
    });

    // --- versions -----------------------------------------------------------------------------------------------------------
    router.get('/api/office/files/:id/versions', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      return db.all('SELECT id, version, size, sha256, author_id, author_name, author_kind, message, restored_from, created_at FROM office_versions WHERE file_id = ? ORDER BY version DESC LIMIT 1000', f.id);
    });

    /** A new version from the editor or an upload: raw body (`?message=&base_version=&force=1`) or JSON {data, message, base_version, force}. */
    router.post('/api/office/files/:id/versions', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      const buf = bytesOf(ctx);
      if (!buf) throw bad('Dateiinhalt fehlt');
      const message = str(param(ctx, 'message'), 'Notiz', { max: LIMITS.message }) || 'Gespeichert';
      const base = Number(param(ctx, 'base_version') ?? 0);
      const force = [true, 'true', '1', 1].includes(param(ctx, 'force') as never);
      const v = saveVersion(app, ctx, f, buf, { message, baseVersion: Number.isInteger(base) && base > 0 ? base : null, force });
      return { ...fileOut(app, f as FileRow & Record<string, unknown>), saved_version: v.version };
    });

    /** Restore = the old content as the next version (nothing is overwritten). */
    router.post('/api/office/files/:id/versions/:version/restore', 'location', (ctx) => {
      const f = getFile(app, ctx.locationId, ctx.params.id);
      const n = Number(ctx.params.version);
      if (!Number.isInteger(n) || n < 1) throw bad('Ungültige Versionsnummer');
      const old = getVersion(app, f, n);
      if (old.version === f.version) throw bad('Das ist schon die aktuelle Version');
      const v = saveVersion(app, ctx, f, readVersion(app, old), { message: `Version ${old.version} wiederhergestellt`, restoredFrom: old.version });
      return { ...fileOut(app, f as FileRow & Record<string, unknown>), saved_version: v.version };
    });

    // --- browser editors -----------------------------------------------------------------------------------------------------
    router.get('/office/bridge.js', 'public', () => bridgeScript());
    router.get('/office/app/:kind', 'user', (ctx) => editorPage(app, ctx, ctx.params.kind, maxFileBytes()));
    router.get('/office/app/:kind/:name', 'public', (ctx) => editorAsset(ctx, ctx.params.kind, ctx.params.name));
  },
};
