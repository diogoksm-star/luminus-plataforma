/**
 * Upload checks shared by every module: the bytes must match the type the client claims (no HTML or
 * scripts disguised as images/PDFs), and stored files get an extension from the checked type, never
 * from the name the client sent.
 */

const ZIP = (b: Buffer) => b.length >= 4 && b.readUInt32LE(0) === 0x04034b50;
const OLE = (b: Buffer) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));

const CHECKS: Record<string, (b: Buffer) => boolean> = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/gif': (b) => b.subarray(0, 4).toString('latin1') === 'GIF8',
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  'image/heic': (b) => b.subarray(4, 8).toString('latin1') === 'ftyp',
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  'application/zip': ZIP,
  'application/msword': OLE,
  'application/vnd.ms-excel': OLE,
  'application/vnd.ms-powerpoint': OLE,
  'application/rtf': (b) => b.length >= 5 && b.subarray(0, 5).toString('latin1') === '{\\rtf',
  'text/rtf': (b) => b.length >= 5 && b.subarray(0, 5).toString('latin1') === '{\\rtf',
  'audio/mpeg': (b) => b.length >= 3 && (b.subarray(0, 3).toString('latin1') === 'ID3' || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)),
  'audio/mp3': (b) => b.length >= 3 && (b.subarray(0, 3).toString('latin1') === 'ID3' || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)),
  'audio/wav': (b) => b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WAVE',
  'audio/x-wav': (b) => b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WAVE',
  'audio/ogg': (b) => b.length >= 4 && b.subarray(0, 4).toString('latin1') === 'OggS',
  'audio/opus': (b) => b.length >= 4 && b.subarray(0, 4).toString('latin1') === 'OggS',
  'audio/mp4': (b) => (b.length >= 8 && b.subarray(4, 8).toString('latin1') === 'ftyp') || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xf0) === 0xf0),
  'audio/x-m4a': (b) => b.length >= 8 && b.subarray(4, 8).toString('latin1') === 'ftyp',
  'audio/aac': (b) => b.length >= 2 && b[0] === 0xff && (b[1] & 0xf0) === 0xf0,
  'audio/webm': (b) => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
};

/** Does the content fit the claimed type? Office Open XML / OpenDocument are ZIP containers; text must not be binary or HTML. */
export function contentMatches(mime: string, buf: Buffer): boolean {
  const check = CHECKS[mime];
  if (check) return check(buf);
  if (/^application\/vnd\.(openxmlformats-officedocument|oasis\.opendocument)\./.test(mime)) return ZIP(buf);
  if (mime === 'text/plain' || mime === 'text/csv' || mime === 'text/markdown' || mime === 'text/x-markdown') {
    const head = buf.subarray(0, 1024).toString('utf8');
    return !buf.subarray(0, 1024).includes(0) && !/<\s*(script|html|svg|iframe|body)\b/i.test(head);
  }
  return false;
}

const EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'application/msword': '.doc',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/rtf': '.rtf',
  'text/rtf': '.rtf',
  'text/plain': '.txt',
  'text/markdown': '.md',
  'text/x-markdown': '.md',
  'text/csv': '.csv',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/webm': '.webm',
};

/** File extension for a checked type (Office/OpenDocument keep their usual one from the type name). */
export function extFor(mime: string): string {
  if (EXT[mime]) return EXT[mime];
  const m = mime.match(/(wordprocessingml|spreadsheetml|presentationml)/);
  if (m) return { wordprocessingml: '.docx', spreadsheetml: '.xlsx', presentationml: '.pptx' }[m[1]]!;
  const od = mime.match(/opendocument\.(text|spreadsheet|presentation)/);
  if (od) return { text: '.odt', spreadsheet: '.ods', presentation: '.odp' }[od[1]]!;
  return '.bin';
}
