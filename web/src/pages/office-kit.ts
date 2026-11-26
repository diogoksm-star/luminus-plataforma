import { ApiError, currentLocation } from '../api';

/**
 * Shared pieces of the Office area (pages/Office.tsx, OfficeFile.tsx, OfficeEditor.tsx):
 * types and raw upload helpers.
 */

export type OfficeCategory = 'all' | 'pdf' | 'doc' | 'sheet' | 'presentation' | 'image' | 'audio' | 'archive';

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

export const ACCEPT = '.pdf,.docx,.doc,.odt,.txt,.md,.rtf,.xlsx,.xls,.ods,.csv,.pptx,.ppt,.odp,.png,.jpg,.jpeg,.gif,.webp,.mp3,.m4a,.aac,.ogg,.opus,.wav,.webm,.zip';

export const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  odt: 'application/vnd.oasis.opendocument.text',
  txt: 'text/plain',
  md: 'text/markdown',
  rtf: 'application/rtf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  csv: 'text/csv',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  odp: 'application/vnd.oasis.opendocument.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  m4a: 'audio/x-m4a',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  webm: 'audio/webm',
  zip: 'application/zip',
};

export interface OfficeLock {
  user_id: string | null;
  user_name: string;
  expires_at: string;
  mine?: boolean;
}

export interface OfficeFolder {
  id: string;
  name: string;
  file_count: number;
  updated_at: string;
}

export interface OfficeFileRow {
  id: string;
  kind: OfficeKind;
  name: string;
  size: number;
  version: number;
  folder?: string;
  wiki_page_id?: string | null;
  wiki_page_title?: string | null;
  contact_id: string | null;
  deal_id: string | null;
  project_id: string | null;
  contact_name?: string | null;
  deal_name?: string | null;
  project_name?: string | null;
  created_by_name: string;
  updated_by_name: string;
  created_at: string;
  updated_at: string;
  open_comments?: number;
  lock: OfficeLock | null;
}

export interface OfficeVersion {
  id: string;
  version: number;
  size: number;
  author_name: string;
  author_kind: 'user' | 'agent' | 'bot';
  message: string;
  restored_from: number | null;
  created_at: string;
}

export interface OfficeDetail extends OfficeFileRow {
  versions: OfficeVersion[];
  editor_file_url: string | null;
}

export interface OfficeStatus {
  kinds?: { kind: OfficeKind; label: string; one: string; ext: string; category: OfficeCategory }[];
  editors: Record<string, boolean>;
  engines: Record<string, boolean>;
  sandbox: 'strict' | 'same-origin';
  lock_ttl_ms: number;
  lock_renew_ms: number;
  limits: { max_bytes: number; quota_bytes: number | null; used_bytes: number };
}

export interface OfficeComment {
  id: string;
  version: number | null;
  parent_id: string | null;
  body: string;
  author_id: string | null;
  author_name: string;
  resolved_at: string | null;
  created_at: string;
}

/** Sends file bytes as the raw body. */
export async function postBytes<T = any>(path: string, bytes: ArrayBuffer | Blob, query: Record<string, string> = {}): Promise<T> {
  const qs = new URLSearchParams(query).toString();
  const r = await fetch(`${path}${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: { 'x-pghl': '1', 'content-type': 'application/octet-stream', ...(currentLocation() ? { 'x-location-id': currentLocation() } : {}) },
    body: bytes,
    credentials: 'same-origin',
  });
  const data = (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null;
  if (!r.ok) throw new ApiError(r.status, data?.error || `Erro ${r.status}`, data);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('pghl:saved', { detail: { method: 'POST', path } }));
  return data as T;
}

/** The bytes of a file version. */
export async function fetchBytes(fileId: string, version?: number): Promise<ArrayBuffer> {
  const r = await fetch(`/api/office/files/${encodeURIComponent(fileId)}/raw${version ? `?version=${version}` : ''}`, { headers: { 'x-location-id': currentLocation() }, credentials: 'same-origin' });
  if (!r.ok) throw new ApiError(r.status, `Erro ${r.status}`);
  return r.arrayBuffer();
}

export const sizeLabel = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export const randomChannel = () => {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
};

export function getFileCategory(kind: OfficeKind): OfficeCategory {
  if (kind === 'pdf') return 'pdf';
  if (['docx', 'doc', 'odt', 'txt', 'md', 'rtf'].includes(kind)) return 'doc';
  if (['xlsx', 'xls', 'ods', 'csv'].includes(kind)) return 'sheet';
  if (['pptx', 'ppt', 'odp'].includes(kind)) return 'presentation';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(kind)) return 'image';
  if (['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'webm'].includes(kind)) return 'audio';
  return 'archive';
}
