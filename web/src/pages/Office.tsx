// luminus-native-pt: interface local de Documentos por cliente.
import { useRef, useState, type DragEvent } from 'react';
import { Download, Eye, FilePlus, Folder, FolderPlus, Pencil, Settings2, Trash2, Upload } from 'lucide-react';
import './office.css';
import { ago, api, currentLocation } from '../api';
import { useSession } from '../session';
import { Badge, Empty, Field, Input, Modal, PageHead, Select, Spinner, Tabs, act, confirmDialog, navigate, pressable, toast, toastError, useLoad } from '../ui';
import { ACCEPT, MIME, postBytes, sizeLabel, type OfficeCategory, type OfficeFileRow, type OfficeFolder, type OfficeKind, type OfficeStatus } from './office-kit';
import { Faces, KindIcon, OrganizeDialog, useOpenBy } from './OfficeParts';
import { OfficeFile } from './OfficeFile';

/**
 * Documentos por cliente/subconta: enviar (botão ou arrastar e soltar, vários de uma vez), pastas, filtro por tipo, busca pelo
 * nome e ações diretas em cada arquivo (abrir, baixar, organizar = renomear/pasta/Wiki, excluir). Um arquivo abre em
 * OfficeFile.tsx com a pré-visualização. Contrato do servidor: server/modules/office.ts.
 */

function NewFileDialog({ kind, folder, onClose, onCreated }: { kind: OfficeKind; folder?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const title = kind === 'xlsx' ? 'Nova planilha' : 'Novo documento';

  const create = async () => {
    setBusy(true);
    const f = await act(() => api.post<OfficeFileRow>('/api/office/files', { kind, name: name.trim() || undefined, folder: folder || undefined }), 'Arquivo criado');
    setBusy(false);
    if (f) {
      onClose();
      onCreated(f.id);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy} onClick={create} data-tour="office-create">Criar</button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Field label="Nome do arquivo">
          <Input value={name} onChange={setName} autoFocus placeholder={title} maxLength={150} />
        </Field>
      </form>
    </Modal>
  );
}

function FolderDialog({ folder, onClose, onDone }: { folder: OfficeFolder | null; onClose: () => void; onDone: (name: string) => void }) {
  const [name, setName] = useState(folder ? folder.name : '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const r = await act<{ name: string }>(
      () => (folder ? api.patch(`/api/office/folders/${folder.id}`, { name: name.trim() }) : api.post('/api/office/folders', { name: name.trim() })),
      folder ? 'Pasta renomeada' : 'Pasta criada',
    );
    setBusy(false);
    if (r) {
      onDone(r.name);
      onClose();
    }
  };

  return (
    <Modal
      title={folder ? 'Renomear pasta' : 'Nova pasta'}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy || !name.trim()} onClick={save}>{folder ? 'Salvar' : 'Criar pasta'}</button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Nome da pasta">
          <Input value={name} onChange={setName} autoFocus placeholder="Ex.: Contratos, Financeiro, Áudios de reunião" maxLength={100} />
        </Field>
      </form>
    </Modal>
  );
}

function OfficeList() {
  const session = useSession();
  const locId = currentLocation();
  const here = session.locations.find((l) => l.id === locId);

  const [category, setCategory] = useState<OfficeCategory>('all');
  const [folder, setFolder] = useState<string>(''); // '' = todas, '__none__' = sem pasta, senão o nome da pasta
  const [q, setQ] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);

  const [newKind, setNewKind] = useState<OfficeKind | null>(null);
  const [folderModal, setFolderModal] = useState<OfficeFolder | null | false>(false);
  const [organizing, setOrganizing] = useState<OfficeFileRow | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);
  const openBy = useOpenBy();

  const status = useLoad<OfficeStatus>(() => api.get('/api/office/status'), []);
  const folders = useLoad<OfficeFolder[]>(() => api.get('/api/office/folders'), []);
  const queryParams = new URLSearchParams({
    ...(category !== 'all' ? { category } : {}),
    ...(folder ? { folder } : {}),
    ...(q.trim() ? { q: q.trim() } : {}),
    limit: '200',
  });
  const list = useLoad<OfficeFileRow[]>(() => api.get(`/api/office/files?${queryParams}`), [category, folder, q]);

  const reloadAll = () => {
    void list.reload();
    void folders.reload();
    void status.reload();
  };

  const target = folder && folder !== '__none__' ? folder : '';

  const uploadFiles = async (files: File[]) => {
    if (!files.length || progress) return;
    const max = status.data?.limits.max_bytes ?? 25 * 1024 * 1024;
    let ok = 0;
    let last: OfficeFileRow | undefined;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setProgress({ done: i, total: files.length, name: f.name });
      if (f.size > max) {
        toastError(new Error(`"${f.name}" tem ${sizeLabel(f.size)} – o máximo é ${sizeLabel(max)} por arquivo`));
        continue;
      }
      const ext = f.name.toLowerCase().split('.').pop() || '';
      try {
        last = await postBytes<OfficeFileRow>('/api/office/files', f, { name: f.name, mime: f.type || MIME[ext] || 'application/octet-stream', ...(target ? { folder: target } : {}) });
        ok++;
      } catch (e) {
        toastError(e);
      }
    }
    setProgress(null);
    if (fileInput.current) fileInput.current.value = '';
    if (ok) {
      toast(ok === 1 ? `"${last?.name}" enviado` : `${ok} arquivos enviados`);
      reloadAll();
    }
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragOver(false);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    void uploadFiles([...(e.dataTransfer.files ?? [])]);
  };

  const deleteFile = async (f: OfficeFileRow) => {
    if (!(await confirmDialog(`Excluir "${f.name}" com todas as versões? Isso não pode ser desfeito.`, { danger: true, confirm: 'Excluir' }))) return;
    if (await act(() => api.del(`/api/office/files/${f.id}`), 'Arquivo excluído')) reloadAll();
  };

  const deleteFolder = async (f: OfficeFolder) => {
    if (!(await confirmDialog(`Excluir a pasta "${f.name}"? Os arquivos dela continuam salvos, só ficam "Sem pasta".`, { danger: true, confirm: 'Excluir pasta' }))) return;
    if (await act(() => api.del(`/api/office/folders/${f.id}`), 'Pasta excluída')) {
      setFolder('');
      reloadAll();
    }
  };

  const folderList = folders.data ?? [];
  const rows = list.data ?? [];
  const currentFolder = folderList.find((f) => f.name === folder);
  const limits = status.data?.limits;

  const categoryTabs: [string, string][] = [
    ['all', 'Todos'],
    ['pdf', 'PDF'],
    ['doc', 'Documentos'],
    ['sheet', 'Planilhas'],
    ['presentation', 'Apresentações'],
    ['image', 'Imagens'],
    ['audio', 'Áudios'],
    ['archive', 'ZIP'],
  ];

  const download = (f: OfficeFileRow) => `/api/office/files/${f.id}/download?locationId=${encodeURIComponent(locId)}`;

  return (
    <div className="of-page">
      <PageHead title={`Documentos · ${here?.name || 'Subconta'}`} sub="Todos os arquivos deste cliente em um só lugar: PDFs, documentos, planilhas, imagens e áudios.">
        <div className="of-new" data-tour="office-new">
          {session.locations.length > 1 && (
            <label className="of-loc" title="Trocar de cliente/subconta">
              <span className="muted small">Cliente:</span>
              <Select value={locId} onChange={(v) => v !== locId && session.switchLocation(v, 'office')} options={session.locations.map((l) => [l.id, l.name] as [string, string])} aria="Trocar de cliente/subconta" />
            </label>
          )}
          <button className="btn secondary" onClick={() => setFolderModal(null)}>
            <FolderPlus size={16} aria-hidden="true" /> Nova pasta
          </button>
          <button className="btn secondary" onClick={() => setNewKind('docx')}>
            <FilePlus size={16} aria-hidden="true" /> Novo documento
          </button>
        </div>
      </PageHead>

      <input ref={fileInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => void uploadFiles([...(e.target.files ?? [])])} aria-label="Escolher arquivos para enviar" />

      <div
        className={`of-dropzone${dragOver ? ' drag-active' : ''}${progress ? ' busy' : ''}`}
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        data-tour="office-upload"
      >
        {progress ? (
          <div className="of-progress" role="status" aria-live="polite">
            <Spinner />
            <strong>
              Enviando {progress.done + 1} de {progress.total}…
            </strong>
            <span className="muted small of-ellipsis">{progress.name}</span>
            <div className="of-bar"><span style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} /></div>
          </div>
        ) : (
          <>
            <Upload size={28} aria-hidden="true" className="of-drop-ico" />
            <div className="of-dropzone-text">{dragOver ? 'Solte para enviar' : 'Arraste os arquivos para cá'}</div>
            <button type="button" className="btn of-upload-btn" onClick={() => fileInput.current?.click()}>
              <Upload size={18} aria-hidden="true" /> Enviar arquivos
            </button>
            <div className="of-dropzone-sub">
              PDF, Word, Excel, PowerPoint, imagens, áudios e ZIP · até {sizeLabel(limits?.max_bytes ?? 25 * 1024 * 1024)} cada
              {target && (
                <>
                  {' · vão para a pasta '}
                  <strong>{target}</strong>
                </>
              )}
            </div>
          </>
        )}
      </div>

      <div className="of-folders" role="group" aria-label="Pastas">
        <button className={`of-folder-pill${folder === '' ? ' active' : ''}`} onClick={() => setFolder('')}>
          Todos os arquivos
        </button>
        <button className={`of-folder-pill${folder === '__none__' ? ' active' : ''}`} onClick={() => setFolder('__none__')}>
          Sem pasta
        </button>
        {folderList.map((f) => (
          <button key={f.id} className={`of-folder-pill${folder === f.name ? ' active' : ''}`} onClick={() => setFolder(f.name)}>
            <Folder size={14} aria-hidden="true" />
            <span>{f.name}</span>
            <span className="chip-count">{f.file_count}</span>
          </button>
        ))}
        <button className="of-folder-pill add" onClick={() => setFolderModal(null)}>
          <FolderPlus size={14} aria-hidden="true" /> Nova pasta
        </button>
      </div>

      {currentFolder && (
        <div className="of-folder-bar">
          <Folder size={16} aria-hidden="true" /> <strong>{currentFolder.name}</strong>
          <span className="muted small">{currentFolder.file_count === 1 ? '1 arquivo' : `${currentFolder.file_count} arquivos`}</span>
          <span className="of-folder-bar-actions">
            <button className="btn small secondary" onClick={() => setFolderModal(currentFolder)}>
              <Pencil size={13} aria-hidden="true" /> Renomear pasta
            </button>
            <button className="btn small secondary danger-text" onClick={() => void deleteFolder(currentFolder)}>
              <Trash2 size={13} aria-hidden="true" /> Excluir pasta
            </button>
          </span>
        </div>
      )}

      <div className="of-filters">
        <Tabs tabs={categoryTabs} value={category} onChange={(v) => setCategory(v as OfficeCategory)} />
        <input className="of-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pelo nome…" aria-label="Buscar arquivos pelo nome" />
      </div>

      {list.loading && !list.data ? (
        <Spinner />
      ) : !rows.length ? (
        <Empty tour="office-empty">
          {q || category !== 'all' || folder ? 'Nenhum arquivo encontrado com esses filtros.' : 'Nenhum arquivo ainda – arraste arquivos para a área acima ou clique em "Enviar arquivos".'}
        </Empty>
      ) : (
        <ul className="of-list" aria-label="Arquivos">
          {rows.map((f) => {
            const viewers = openBy.filter((p) => p.page === `/office/${f.id}`);
            const linked = [f.contact_name, f.deal_name, f.project_name].filter(Boolean).join(' · ');
            return (
              <li key={f.id} className="of-item">
                <div className="of-item-main click" {...pressable(() => navigate(`office/${f.id}`))} aria-label={`Abrir ${f.name}`}>
                  <KindIcon kind={f.kind} size={26} />
                  <div className="of-item-text">
                    <span className="of-item-name">{f.name}</span>
                    <span className="of-item-meta muted small">
                      {sizeLabel(f.size)} · {ago(f.updated_at)}
                      {f.updated_by_name ? ` · ${f.updated_by_name}` : ''}
                      {f.version > 1 ? ` · v${f.version}` : ''}
                    </span>
                    <span className="of-item-tags">
                      {f.folder && folder !== f.folder && (
                        <span className="of-badge-tag of-badge-folder">
                          <Folder size={11} aria-hidden="true" /> {f.folder}
                        </span>
                      )}
                      {f.wiki_page_title && <span className="of-badge-tag of-badge-wiki">Wiki: {f.wiki_page_title}</span>}
                      {linked && <span className="of-badge-tag">{linked}</span>}
                      {f.lock && <Badge tone="yellow">{f.lock.user_name} editando</Badge>}
                      {!!f.open_comments && <Badge tone="blue">{f.open_comments === 1 ? '1 comentário' : `${f.open_comments} comentários`}</Badge>}
                      <Faces list={viewers} label={`Aberto agora por ${viewers.map((p) => p.name).join(', ')}`} />
                    </span>
                  </div>
                </div>
                <div className="of-row-actions">
                  <button className="btn small secondary" onClick={() => navigate(`office/${f.id}`)} aria-label={`Abrir ${f.name}`}>
                    <Eye size={15} aria-hidden="true" /> <span className="of-lbl">Abrir</span>
                  </button>
                  <a className="btn small secondary" href={download(f)} download aria-label={`Baixar ${f.name}`}>
                    <Download size={15} aria-hidden="true" /> <span className="of-lbl">Baixar</span>
                  </a>
                  <button className="btn small secondary" onClick={() => setOrganizing(f)} aria-label={`Organizar ${f.name} (renomear, pasta, Wiki)`}>
                    <Settings2 size={15} aria-hidden="true" /> <span className="of-lbl">Organizar</span>
                  </button>
                  <button className="btn small secondary danger-text" onClick={() => void deleteFile(f)} aria-label={`Excluir ${f.name}`} title="Excluir">
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {limits && (
        <p className="muted small of-usage">
          Espaço usado por este cliente: {sizeLabel(limits.used_bytes)}
          {limits.quota_bytes ? ` de ${sizeLabel(limits.quota_bytes)}` : ''}
        </p>
      )}

      {newKind && <NewFileDialog kind={newKind} folder={target || undefined} onClose={() => setNewKind(null)} onCreated={(id) => navigate(`office/${id}`)} />}
      {folderModal !== false && (
        <FolderDialog
          folder={folderModal}
          onClose={() => setFolderModal(false)}
          onDone={(name) => {
            if (folderModal && folder === folderModal.name) setFolder(name);
            reloadAll();
          }}
        />
      )}
      {organizing && <OrganizeDialog file={organizing} folders={folderList} onClose={() => setOrganizing(null)} onDone={reloadAll} />}
    </div>
  );
}

export function Office({ id }: { id?: string }) {
  return id ? <OfficeFile id={id} /> : <OfficeList />;
}
