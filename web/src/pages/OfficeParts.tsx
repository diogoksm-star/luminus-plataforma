// luminus-native-pt: componentes locais de organização de Documentos.
import { Archive, FileCode, FileSpreadsheet, FileText, FileType, Image as ImageIcon, Music, Presentation } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { TFn } from '../i18n';
import { Field, Input, Modal, Select, Spinner, act, useLoad } from '../ui';
import { people, usePresence } from '../presence/store';
import { getFileCategory, type OfficeCategory, type OfficeFileRow, type OfficeFolder, type OfficeKind } from './office-kit';

/** Small pieces shared by the Office list and the file view: labels, icons, who has a file open. */

export const categoryLabels = (t: TFn): Record<OfficeCategory, string> => ({
  all: t('Alle'),
  pdf: 'PDF',
  doc: t('Dokumente'),
  sheet: t('Tabellen'),
  presentation: t('Präsentationen'),
  image: 'Imagens',
  audio: 'Áudios',
  archive: 'Arquivos ZIP',
});

export const kindLabels = (t: TFn): Record<string, string> => ({
  docx: t('Dokumente'),
  doc: 'Word 97-2003',
  odt: 'OpenDocument Text',
  txt: 'Texto',
  md: 'Markdown',
  rtf: 'Rich Text',
  xlsx: t('Tabellen'),
  xls: 'Excel 97-2003',
  ods: 'OpenDocument Planilha',
  csv: 'CSV',
  pptx: t('Präsentationen'),
  ppt: 'PowerPoint 97-2003',
  odp: 'OpenDocument Apresentação',
  pdf: 'PDF',
  png: 'PNG',
  jpg: 'JPG',
  jpeg: 'JPEG',
  gif: 'GIF',
  webp: 'WebP',
  mp3: 'MP3',
  m4a: 'M4A',
  aac: 'AAC',
  ogg: 'OGG',
  opus: 'Opus',
  wav: 'WAV',
  webm: 'WebM',
  zip: 'ZIP',
});

export const kindOne = (t: TFn): Record<string, string> => ({
  docx: t('Dokument'),
  doc: 'Documento Word',
  odt: 'Documento ODT',
  txt: 'Arquivo de Texto',
  md: 'Arquivo Markdown',
  rtf: 'Documento RTF',
  xlsx: t('Tabelle'),
  xls: 'Planilha Excel',
  ods: 'Planilha ODS',
  csv: 'Arquivo CSV',
  pptx: t('Präsentation'),
  ppt: 'Apresentação PPT',
  odp: 'Apresentação ODP',
  pdf: 'PDF',
  png: 'Imagem PNG',
  jpg: 'Imagem JPG',
  jpeg: 'Imagem JPEG',
  gif: 'Imagem GIF',
  webp: 'Imagem WebP',
  mp3: 'Áudio MP3',
  m4a: 'Áudio M4A',
  aac: 'Áudio AAC',
  ogg: 'Áudio OGG',
  opus: 'Áudio Opus',
  wav: 'Áudio WAV',
  webm: 'Áudio WebM',
  zip: 'Arquivo ZIP',
});

export function KindIcon({ kind, size = 18 }: { kind: OfficeKind | string; size?: number }) {
  const cat = getFileCategory(kind as OfficeKind);
  if (cat === 'pdf') return <FileType size={size} className="of-ico of-pdf" aria-hidden="true" />;
  if (cat === 'image') return <ImageIcon size={size} className="of-ico of-image" aria-hidden="true" />;
  if (cat === 'audio') return <Music size={size} className="of-ico of-audio" aria-hidden="true" />;
  if (cat === 'sheet') return <FileSpreadsheet size={size} className="of-ico of-xlsx" aria-hidden="true" />;
  if (cat === 'presentation') return <Presentation size={size} className="of-ico of-pptx" aria-hidden="true" />;
  if (cat === 'archive') return <Archive size={size} className="of-ico of-archive" aria-hidden="true" />;
  if (kind === 'md' || kind === 'txt') return <FileCode size={size} className="of-ico of-docx" aria-hidden="true" />;
  return <FileText size={size} className="of-ico of-docx" aria-hidden="true" />;
}

/** Who has a file open right now. */
export function useOpenBy(fileId?: string) {
  const { peers } = usePresence();
  return people(peers.filter((p) => !!p.page && (fileId ? p.page === `/office/${fileId}` || p.page.startsWith(`/office/${fileId}/`) : p.page.startsWith('/office/'))));
}

export function Faces({ list, label }: { list: { id: string; name: string; color: string }[]; label: string }) {
  if (!list.length) return null;
  return (
    <span className="of-faces" title={label} aria-label={label}>
      {list.slice(0, 4).map((p) => (
        <span key={p.id} className="of-face" style={{ background: p.color }} aria-hidden="true">
          {p.name.slice(0, 1).toUpperCase()}
        </span>
      ))}
    </span>
  );
}

export type WikiPageOption = { id: string; title: string; space_name: string };

/** Rename, move to a folder and link to a wiki page – one simple dialog (also used from the file view). */
export function OrganizeDialog({ file, folders, onClose, onDone }: { file: OfficeFileRow; folders: OfficeFolder[]; onClose: () => void; onDone: () => void }) {
  const ext = `.${file.name.split('.').pop() ?? ''}`;
  const [name, setName] = useState(file.name.endsWith(ext) ? file.name.slice(0, -ext.length) : file.name);
  const [folder, setFolder] = useState(file.folder || '');
  const [wiki, setWiki] = useState(file.wiki_page_id || '');
  const [busy, setBusy] = useState(false);
  const pages = useLoad<WikiPageOption[]>(() => api.get('/api/office/wiki-pages'), []);

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const r = await act(() => api.patch(`/api/office/files/${file.id}`, { name: name.trim(), folder, wiki_page_id: wiki || null }), 'Alterações salvas');
    setBusy(false);
    if (r) {
      onDone();
      onClose();
    }
  };

  const folderOptions: [string, string][] = [['', 'Sem pasta'], ...folders.map((f) => [f.name, f.name] as [string, string])];
  const wikiOptions: [string, string][] = [
    ['', 'Nenhuma página'],
    ...(pages.data ?? []).map((p) => [p.id, p.space_name ? `${p.title} · ${p.space_name}` : p.title] as [string, string]),
  ];

  return (
    <Modal
      title="Organizar arquivo"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy || !name.trim()} onClick={save}>Salvar</button>
        </>
      }
    >
      <form className="of-organize" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Nome" hint={`A extensão ${ext} é mantida.`}>
          <Input value={name} onChange={setName} autoFocus maxLength={150} />
        </Field>
        <Field label="Pasta">
          <Select value={folder} onChange={setFolder} options={folderOptions} />
        </Field>
        <Field label="Vincular a uma página da Wiki" hint="O arquivo aparece no fim da página escolhida.">
          {pages.loading && !pages.data ? <Spinner /> : <Select value={wiki} onChange={setWiki} options={wikiOptions} />}
        </Field>
      </form>
    </Modal>
  );
}
