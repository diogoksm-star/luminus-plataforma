/**
 * Office (Dokumente, Tabellen, Präsentationen, PDF, Bilder, Audio, Archive) as data: kinds of file, their types and limits,
 * how names, links, commands and edit locks are checked. Pure code without Node or browser APIs.
 */

export type OfficeCategory = 'pdf' | 'doc' | 'sheet' | 'presentation' | 'image' | 'audio' | 'archive';

export type OfficeKind =
  | 'docx' | 'doc' | 'odt' | 'txt' | 'md' | 'rtf'
  | 'xlsx' | 'xls' | 'ods' | 'csv'
  | 'pptx' | 'ppt' | 'odp'
  | 'pdf'
  | 'png' | 'jpg' | 'jpeg' | 'gif' | 'webp'
  | 'mp3' | 'm4a' | 'aac' | 'ogg' | 'opus' | 'wav' | 'webm'
  | 'zip';

export const OFFICE_KINDS: OfficeKind[] = [
  'docx', 'doc', 'odt', 'txt', 'md', 'rtf',
  'xlsx', 'xls', 'ods', 'csv',
  'pptx', 'ppt', 'odp',
  'pdf',
  'png', 'jpg', 'jpeg', 'gif', 'webp',
  'mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'webm',
  'zip',
];

/** The kinds with a browser editor, a headless engine and a blank template (the rest is stored, previewed and downloaded). */
export type EditableKind = 'docx' | 'xlsx' | 'pptx' | 'pdf';
export const EDITABLE_OFFICE_KINDS: EditableKind[] = ['docx', 'xlsx', 'pptx', 'pdf'];
export const isEditable = (k: unknown): k is EditableKind => typeof k === 'string' && (EDITABLE_OFFICE_KINDS as string[]).includes(k);

export interface KindInfo {
  label: string;
  one: string;
  mime: string;
  ext: string;
  category: OfficeCategory;
  saveExts: string[];
  saveShift?: true;
}

export const KINDS: Record<OfficeKind, KindInfo> = {
  // Documentos
  docx: { label: 'Dokumente', one: 'Dokument', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx', category: 'doc', saveExts: ['docx'] },
  doc: { label: 'Dokumente (Word 97-2003)', one: 'Dokument', mime: 'application/msword', ext: 'doc', category: 'doc', saveExts: ['doc'] },
  odt: { label: 'OpenDocument Text', one: 'Dokument', mime: 'application/vnd.oasis.opendocument.text', ext: 'odt', category: 'doc', saveExts: ['odt'] },
  txt: { label: 'Textdateien', one: 'Textdatei', mime: 'text/plain', ext: 'txt', category: 'doc', saveExts: ['txt'] },
  md: { label: 'Markdown', one: 'Markdown-Datei', mime: 'text/markdown', ext: 'md', category: 'doc', saveExts: ['md'] },
  rtf: { label: 'Rich Text', one: 'RTF-Dokument', mime: 'application/rtf', ext: 'rtf', category: 'doc', saveExts: ['rtf'] },

  // Planilhas
  xlsx: { label: 'Tabellen', one: 'Tabelle', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx', category: 'sheet', saveExts: ['xlsx'], saveShift: true },
  xls: { label: 'Tabellen (Excel 97-2003)', one: 'Tabelle', mime: 'application/vnd.ms-excel', ext: 'xls', category: 'sheet', saveExts: ['xls'], saveShift: true },
  ods: { label: 'OpenDocument Tabelle', one: 'Tabelle', mime: 'application/vnd.oasis.opendocument.spreadsheet', ext: 'ods', category: 'sheet', saveExts: ['ods'], saveShift: true },
  csv: { label: 'CSV-Dateien', one: 'CSV-Tabelle', mime: 'text/csv', ext: 'csv', category: 'sheet', saveExts: ['csv'], saveShift: true },

  // Apresentações
  pptx: { label: 'Präsentationen', one: 'Präsentation', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx', category: 'presentation', saveExts: ['pptx', 'deckcraft'] },
  ppt: { label: 'Präsentationen (PowerPoint 97-2003)', one: 'Präsentation', mime: 'application/vnd.ms-powerpoint', ext: 'ppt', category: 'presentation', saveExts: ['ppt'] },
  odp: { label: 'OpenDocument Präsentation', one: 'Präsentation', mime: 'application/vnd.oasis.opendocument.presentation', ext: 'odp', category: 'presentation', saveExts: ['odp'] },

  // PDF
  pdf: { label: 'PDF', one: 'PDF', mime: 'application/pdf', ext: 'pdf', category: 'pdf', saveExts: ['pdf'] },

  // Imagens
  png: { label: 'PNG-Bilder', one: 'PNG-Bild', mime: 'image/png', ext: 'png', category: 'image', saveExts: ['png'] },
  jpg: { label: 'JPG-Bilder', one: 'JPG-Bild', mime: 'image/jpeg', ext: 'jpg', category: 'image', saveExts: ['jpg', 'jpeg'] },
  jpeg: { label: 'JPEG-Bilder', one: 'JPEG-Bild', mime: 'image/jpeg', ext: 'jpeg', category: 'image', saveExts: ['jpeg', 'jpg'] },
  gif: { label: 'GIF-Bilder', one: 'GIF-Bild', mime: 'image/gif', ext: 'gif', category: 'image', saveExts: ['gif'] },
  webp: { label: 'WebP-Bilder', one: 'WebP-Bild', mime: 'image/webp', ext: 'webp', category: 'image', saveExts: ['webp'] },

  // Áudio
  mp3: { label: 'MP3-Audiodateien', one: 'MP3-Audiodatei', mime: 'audio/mpeg', ext: 'mp3', category: 'audio', saveExts: ['mp3'] },
  m4a: { label: 'M4A-Audiodateien', one: 'M4A-Audiodatei', mime: 'audio/mp4', ext: 'm4a', category: 'audio', saveExts: ['m4a'] },
  aac: { label: 'AAC-Audiodateien', one: 'AAC-Audiodatei', mime: 'audio/aac', ext: 'aac', category: 'audio', saveExts: ['aac'] },
  ogg: { label: 'OGG-Audiodateien', one: 'OGG-Audiodatei', mime: 'audio/ogg', ext: 'ogg', category: 'audio', saveExts: ['ogg'] },
  opus: { label: 'Opus-Audiodateien', one: 'Opus-Audiodatei', mime: 'audio/opus', ext: 'opus', category: 'audio', saveExts: ['opus'] },
  wav: { label: 'WAV-Audiodateien', one: 'WAV-Audiodatei', mime: 'audio/wav', ext: 'wav', category: 'audio', saveExts: ['wav'] },
  webm: { label: 'WebM-Audiodateien', one: 'WebM-Audiodatei', mime: 'audio/webm', ext: 'webm', category: 'audio', saveExts: ['webm'] },

  // Archive
  zip: { label: 'ZIP-Archive', one: 'ZIP-Archiv', mime: 'application/zip', ext: 'zip', category: 'archive', saveExts: ['zip'] },
};

export const isKind = (v: unknown): v is OfficeKind => typeof v === 'string' && (OFFICE_KINDS as string[]).includes(v);

export function categoryOf(kind: OfficeKind): OfficeCategory {
  return KINDS[kind]?.category ?? 'doc';
}

/**
 * The kind of an upload: from the file name's extension when it is a known kind (so "foto.jpeg" stays .jpeg and an audio
 * that the browser calls video/webm still counts as audio), else from the claimed type. The bytes are checked against the
 * kind afterwards (core/files.ts), so a wrong extension cannot smuggle in HTML or scripts.
 */
export function kindOf(mime: unknown, name: unknown): OfficeKind | null {
  const ext = String(name ?? '').toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1];
  if (ext && isKind(ext)) return ext;
  const m = String(mime ?? '').toLowerCase().split(';')[0].trim();
  for (const k of OFFICE_KINDS) if (KINDS[k].mime === m) return k;
  const alias: Record<string, OfficeKind> = { 'audio/mp3': 'mp3', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'text/x-markdown': 'md', 'text/rtf': 'rtf', 'image/jpg': 'jpg', 'application/x-zip-compressed': 'zip' };
  return alias[m] ?? null;
}

/** Edit lock ("ausgecheckt"): it ends on its own unless the open editor renews it. */
export const LOCK_TTL_MS = 5 * 60_000;
/** The browser renews its lock this often while the editor is open. */
export const LOCK_RENEW_MS = 60_000;

export const LIMITS = {
  name: 160,
  message: 300,
  comment: 4000,
  commands: 200,
  readChars: 60_000,
  listMax: 200,
};

const DEFAULT_NAMES: Record<OfficeKind, string> = {
  docx: 'Neues Dokument', xlsx: 'Neue Tabelle', pptx: 'Neue Präsentation', pdf: 'Neues PDF',
  doc: 'Neues Dokument', odt: 'Neues Dokument', txt: 'Neuer Text', md: 'Neue Notiz', rtf: 'Neues Dokument',
  xls: 'Neue Tabelle', ods: 'Neue Tabelle', csv: 'Neue Tabelle',
  ppt: 'Neue Präsentation', odp: 'Neue Präsentation',
  png: 'Neues Bild', jpg: 'Neues Bild', jpeg: 'Neues Bild', gif: 'Neues Bild', webp: 'Neues Bild',
  mp3: 'Neues Audio', m4a: 'Neues Audio', aac: 'Neues Audio', ogg: 'Neues Audio', opus: 'Neues Audio', wav: 'Neues Audio', webm: 'Neues Audio',
  zip: 'Neues Archiv',
};

/** A file name as people give it: trimmed, no path or control characters, and ending in the kind's extension. */
export function cleanName(raw: unknown, kind: OfficeKind): string {
  let s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  // a name coming from a path keeps only its last part
  s = s.replace(/^\.+/, '').trim();
  const ext = `.${KINDS[kind].ext}`;
  if (s.toLowerCase().endsWith(ext)) s = s.slice(0, -ext.length).trim();
  if (!s) s = DEFAULT_NAMES[kind];
  return `${s.slice(0, LIMITS.name - ext.length)}${ext}`;
}

/** Keys in command parameters that could name a file, folder or address on the server – never passed to an engine. */
const PATH_KEYS = new Set(['path', 'paths', 'file', 'files', 'filename', 'dir', 'directory', 'folder', 'root', 'src', 'source', 'out', 'output', 'url', 'uri', 'href', 'link', 'csv', 'target', 'dest', 'destination', 'template']);
const PATH_KEY_RE = /(path|file|dir|folder|url|uri|href)$/i;
/** Command families that open, save, export or reach outside the document – the server does that itself. */
const BLOCKED_PREFIX = /^(file|app|ui|tools\.macro|macro|mailings?\.(source|data|open)|print|share|window|help)\b/i;
/** pdf steps: only tools that change the open document */
const PDF_TOOLS = /^(page_(delete|duplicate|insert_blank|move|rotate|set_box|add_text|number)|text_(edit|color)|comment_(add|delete|edit|reply|set_status|lock|mark)|bookmark_(add|delete|move|rename|set_page)|form_(fill|reset|add_field|delete_field|set_props|tab_order)|label_[a-z_]+|redact_(mark|apply|clear)|doc_(set_info|watermark|header_footer|protect|unprotect|flatten|initial_view|background|remove_hidden|remove_marks|optimize|reduce)|undo|redo)$/;

export interface OfficeCommand {
  command: string;
  params: Record<string, unknown>;
}

const COMMAND_ID = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/;

function checkParams(v: unknown, at: string, depth = 0): void {
  if (depth > 8) throw new Error(`${at}: Parameter zu tief verschachtelt`);
  if (Array.isArray(v)) {
    if (v.length > 10_000) throw new Error(`${at}: zu viele Werte`);
    v.forEach((x, i) => checkParams(x, `${at}[${i}]`, depth + 1));
    return;
  }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (PATH_KEYS.has(k.toLowerCase()) || PATH_KEY_RE.test(k)) throw new Error(`${at}: Parameter „${k}“ ist nicht erlaubt (Dateien und Adressen setzt der Server)`);
      checkParams(x, `${at}.${k}`, depth + 1);
    }
    return;
  }
  if (typeof v === 'string' && v.length > 200_000) throw new Error(`${at}: Text zu lang`);
}

export function cleanCommands(raw: unknown, kind: OfficeKind): OfficeCommand[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error('commands muss eine Liste sein');
  if (raw.length > LIMITS.commands) throw new Error(`Höchstens ${LIMITS.commands} Befehle auf einmal`);
  return raw.map((c, i) => {
    const at = `Befehl ${i + 1}`;
    const obj = typeof c === 'string' ? { command: c } : c;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error(`${at}: erwartet {command, params}`);
    const id = String((obj as any).command ?? (obj as any).tool ?? '').trim();
    if (!COMMAND_ID.test(id)) throw new Error(`${at}: ungültiger Befehlsname`);
    if (kind === 'pdf' ? !PDF_TOOLS.test(id) : BLOCKED_PREFIX.test(id)) throw new Error(`${at}: „${id}“ ist hier nicht erlaubt – Öffnen, Speichern und Export übernimmt HyperLevel`);
    const params = (obj as any).params ?? (obj as any).args ?? {};
    if (!params || typeof params !== 'object' || Array.isArray(params)) throw new Error(`${at}: params muss ein Objekt sein`);
    checkParams(params, at);
    return { command: id, params: params as Record<string, unknown> };
  });
}

export function writesToCommands(raw: unknown): OfficeCommand[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error('writes muss eine Liste sein');
  if (raw.length > LIMITS.commands) throw new Error(`Höchstens ${LIMITS.commands} Bereiche auf einmal`);
  const out: OfficeCommand[] = [];
  raw.forEach((w, i) => {
    const at = `Bereich ${i + 1}`;
    if (!w || typeof w !== 'object' || Array.isArray(w)) throw new Error(`${at}: erwartet {range, values}`);
    const range = String((w as any).range ?? '').trim().toUpperCase();
    if (!/^\$?[A-Z]{1,3}\$?\d{1,7}(:\$?[A-Z]{1,3}\$?\d{1,7})?$/.test(range)) throw new Error(`${at}: ungültiger Zellbereich (z. B. A1 oder A1:C3)`);
    const values = (w as any).values;
    if (!Array.isArray(values) || !values.every((r) => Array.isArray(r))) throw new Error(`${at}: values muss eine Liste von Zeilen sein`);
    for (const row of values) for (const v of row) if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) throw new Error(`${at}: Zellwerte müssen Text, Zahl, Wahrheitswert oder leer sein`);
    const sheet = (w as any).sheet;
    if (sheet !== undefined && sheet !== null && sheet !== '') {
      if (typeof sheet !== 'string' || sheet.length > 100) throw new Error(`${at}: ungültiger Blattname`);
      out.push({ command: 'sheet.activate', params: { sheet } });
    }
    checkParams(values, at);
    out.push({ command: 'range.setValues', params: { range, values } });
  });
  return out;
}

export interface LockRow {
  file_id: string;
  user_id: string | null;
  user_name: string;
  acquired_at: string;
  expires_at: string;
}

export const activeLock = (l: LockRow | undefined | null, at = Date.now()): LockRow | null => (l && Date.parse(l.expires_at) > at ? l : null);

export const lockAllows = (l: LockRow | undefined | null, userId: string | null | undefined, at = Date.now()): boolean => {
  const a = activeLock(l, at);
  return !a || (!!userId && a.user_id === userId);
};

export const lockMessage = (l: LockRow) => `${l.user_name || 'Jemand'} bearbeitet die Datei gerade – sie ist bis ${new Date(l.expires_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })} Uhr gesperrt. Schreibgeschützt öffnen oder später erneut versuchen.`;

export function authorLabel(v: { author_name: string; author_kind: string }): string {
  if (v.author_kind === 'agent' && !v.author_name.endsWith('(KI-App)') && !v.author_name.startsWith('KI-Agent')) return `Agente de IA (em nome de ${v.author_name})`;
  return v.author_name || 'Desconhecido';
}
