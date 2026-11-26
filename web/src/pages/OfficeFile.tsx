// luminus-native-pt: visualização local de Documentos.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, FileDown, Lock, Pencil, Save, Settings2, Sparkles, Trash2, Upload } from 'lucide-react';
import './office.css';
import { ApiError, ago, api, currentLocation, dt } from '../api';
import { useT } from '../i18n';
import { useSession } from '../session';
import { Badge, Field, Input, Link, Spinner, Tabs, Textarea, act, confirmAsk, confirmDialog, navigate, toast, toastError, useLoad } from '../ui';
import { ACCEPT, getFileCategory, postBytes, sizeLabel, type OfficeComment, type OfficeDetail, type OfficeFolder, type OfficeStatus, type OfficeVersion } from './office-kit';
import { OfficeEditor, type EditorHandle } from './OfficeEditor';
import { Faces, KindIcon, OrganizeDialog, kindOne, useOpenBy } from './OfficeParts';
import { OfficePdfPreview } from './OfficePdfPreview';

/**
 * Visualização e gestão completa de um documento: pré-visualização inline (PDF, imagens, áudios, texto),
 * ações de download, renomear, mover de pasta, vincular à Wiki, versões e comentários.
 */

type Mode = 'closed' | 'edit' | 'read';

function authorText(v: OfficeVersion) {
  if (v.author_kind === 'agent' && !v.author_name.startsWith('KI-Agent') && !v.author_name.endsWith('(KI-App)')) {
    return `Agente de IA (em nome de ${v.author_name})`;
  }
  return v.author_name || 'Desconhecido';
}

function TextPreview({ fileId }: { fileId: string }) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setContent(null);
    fetch(`/api/office/files/${fileId}/raw?locationId=${encodeURIComponent(currentLocation())}`)
      .then((r) => { if (!r.ok) throw new Error('Falha ao carregar arquivo'); return r.text(); })
      .then((t) => {
        if (active) {
          setContent(t);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fileId]);

  if (loading) return <div className="of-preview-wrap"><Spinner /></div>;
  return (
    <div className="of-preview-wrap">
      <pre className="of-text-preview">{content ?? 'Não foi possível carregar o conteúdo.'}</pre>
    </div>
  );
}

function Versions({ file, onChange }: { file: OfficeDetail; onChange: () => void }) {
  const restore = async (v: OfficeVersion) => {
    if (!confirmAsk(`Restaurar a versão ${v.version}? Ela será salva como uma nova versão ${file.version + 1} — nada será perdido.`)) return;
    if (await act(() => api.post(`/api/office/files/${file.id}/versions/${v.version}/restore`), 'Versão restaurada')) onChange();
  };
  return (
    <ol className="of-versions" data-tour="office-versions">
      {file.versions.map((v) => (
        <li key={v.id} className={v.version === file.version ? 'cur' : ''}>
          <div className="of-v-head">
            <strong>v{v.version}</strong> {v.version === file.version && <Badge tone="green">atual</Badge>} {v.author_kind === 'agent' && <Badge tone="purple">IA</Badge>}
            <span className="muted small">{dt(v.created_at)}</span>
          </div>
          <div className="small">
            {authorText(v)} · {sizeLabel(v.size)}
          </div>
          {v.message && <div className="muted small">{v.message === 'Hochgeladen' ? 'Arquivo enviado' : v.message}</div>}
          <div className="of-v-actions">
            <a className="btn small secondary" href={`/api/office/files/${file.id}/download?version=${v.version}&locationId=${encodeURIComponent(currentLocation())}`} download>
              <Download size={14} aria-hidden="true" /> Baixar
            </a>
            {v.version !== file.version && (
              <button className="btn small secondary" onClick={() => restore(v)}>
                Restaurar
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Comments({ file }: { file: OfficeDetail }) {
  const session = useSession();
  const list = useLoad<OfficeComment[]>(() => api.get(`/api/office/files/${file.id}/comments`), [file.id]);
  const team = useLoad<{ id: string; name: string }[]>(() => api.get('/api/office/people'), []);
  const [body, setBody] = useState('');
  const [toVersion, setToVersion] = useState(false);
  const send = async () => {
    if (!body.trim()) return;
    const r = await act(() => api.post(`/api/office/files/${file.id}/comments`, { body, ...(toVersion ? { version: file.version } : {}) }), 'Comentário enviado');
    if (r) {
      setBody('');
      void list.reload();
    }
  };
  const all = list.data ?? [];
  return (
    <div className="of-comments" data-tour="office-comments">
      {!all.length && <p className="muted small">Nenhum comentário ainda.</p>}
      {all.map((c) => (
        <div key={c.id} className={`of-comment${c.resolved_at ? ' done' : ''}${c.parent_id ? ' reply' : ''}`}>
          <div className="of-v-head">
            <strong>{c.author_name}</strong> {c.version && <Badge>{`v${c.version}`}</Badge>} <span className="muted small">{ago(c.created_at)}</span>
          </div>
          <p>{c.body}</p>
          <div className="of-v-actions">
            <button className="btn small secondary" onClick={async () => (await act(() => api.patch(`/api/office/files/${file.id}/comments/${c.id}`, { resolved: !c.resolved_at }))) && list.reload()}>
              {c.resolved_at ? 'Reabrir' : 'Concluído'}
            </button>
            {(c.author_id === session.user.id || session.user.role === 'admin') && (
              <button className="btn small secondary" aria-label="Excluir comentário" onClick={async () => confirmAsk('Excluir este comentário?') && (await act(() => api.del(`/api/office/files/${file.id}/comments/${c.id}`))) && list.reload()}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      ))}
      <Field label="Novo comentário" hint={team.data?.length ? `Com @Nome você menciona alguém da equipe: ${team.data.map((u) => u.name).slice(0, 4).join(', ')}` : undefined}>
        <Textarea value={body} onChange={setBody} rows={3} maxLength={4000} />
      </Field>
      <label className="of-check">
        <input type="checkbox" checked={toVersion} onChange={(e) => setToVersion(e.target.checked)} /> Vincular à versão v{file.version}
      </label>
      <button className="btn" onClick={send} disabled={!body.trim()}>
        Comentar
      </button>
    </div>
  );
}

function AiBox({ file, status, lockedByOther }: { file: OfficeDetail; status: OfficeStatus; lockedByOther: string | null }) {
  const t = useT('office');
  const [text, setText] = useState('');
  const one = kindOne(t)[file.kind] || 'arquivo';
  const send = () => {
    const prompt = `Analise ou edite o documento "${file.name}" (${one}, ID ${file.id}, versão atual v${file.version}): ${text.trim()}`;
    window.dispatchEvent(new CustomEvent('pghl:agent', { detail: { prompt } }));
    setText('');
    toast('Instrução enviada ao Agente de IA');
  };
  return (
    <div className="of-ai" data-tour="office-ai">
      <p className="muted small">Descreva o que o Agente de IA deve revisar ou sugerir para este arquivo.</p>
      {lockedByOther && <p className="of-note small">{lockedByOther} está editando o arquivo no momento.</p>}
      <Textarea value={text} onChange={setText} rows={4} placeholder="Ex.: Resuma os pontos principais deste documento em 3 tópicos" aria-label="Instrução para a IA" maxLength={2000} />
      <button className="btn" disabled={!text.trim()} onClick={send}>
        <Sparkles size={16} aria-hidden="true" /> Pedir ao Agente de IA
      </button>
    </div>
  );
}

function LinksPanel({ file, onChange, onOrganize }: { file: OfficeDetail; onChange: () => void; onOrganize: () => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ contacts: any[]; opportunities: any[] } | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) return setHits(null);
    const timer = setTimeout(() => api.get(`/api/search?q=${encodeURIComponent(q.trim())}`).then(setHits).catch(() => setHits(null)), 250);
    return () => clearTimeout(timer);
  }, [q]);

  const link = async (patch: Record<string, string | null>) => {
    if (await act(() => api.patch(`/api/office/files/${file.id}`, patch), 'Vínculo salvo')) {
      setQ('');
      onChange();
    }
  };

  return (
    <div className="of-links">
      <dl>
        <dt>Pasta</dt>
        <dd>
          {file.folder ? (
            <span className="of-badge-tag of-badge-folder">{file.folder}</span>
          ) : (
            <span className="muted small">Sem pasta</span>
          )}{' '}
          <button className="btn small secondary" onClick={onOrganize}>
            Alterar pasta
          </button>
        </dd>

        <dt>Wiki</dt>
        <dd>
          {file.wiki_page_title ? (
            <>
              <Link to={`wiki/${file.wiki_page_id}`}>{file.wiki_page_title}</Link>{' '}
              <button className="btn small secondary" onClick={() => link({ wiki_page_id: null })}>
                Desvincular
              </button>
            </>
          ) : (
            <>
              <span className="muted small">—</span>{' '}
              <button className="btn small secondary" onClick={onOrganize}>
                Vincular
              </button>
            </>
          )}
        </dd>

        <dt>Contato</dt>
        <dd>
          {file.contact_id ? (
            <>
              <Link to={`contacts/${file.contact_id}`}>{file.contact_name || 'Contato'}</Link>{' '}
              <button className="btn small secondary" onClick={() => link({ contact_id: null })}>
                Desvincular
              </button>
            </>
          ) : (
            '—'
          )}
        </dd>

        <dt>Negócio / Deal</dt>
        <dd>
          {file.deal_id ? (
            <>
              <Link to={`opportunities/${file.deal_id}`}>{file.deal_name || 'Negócio'}</Link>{' '}
              <button className="btn small secondary" onClick={() => link({ deal_id: null })}>
                Desvincular
              </button>
            </>
          ) : (
            '—'
          )}
        </dd>

        {file.project_id && (
          <>
            <dt>Projeto</dt>
            <dd>
              <Link to={`pm/${file.project_id}`}>{file.project_name || 'Projeto'}</Link>
            </dd>
          </>
        )}

        <dt>Criado em</dt>
        <dd>
          {dt(file.created_at)} · {file.created_by_name}
        </dd>
      </dl>

      <Field label="Vincular a contato ou negócio">
        <Input value={q} onChange={setQ} placeholder="Pesquisar nome ou e-mail…" />
      </Field>
      {hits && (
        <div className="of-hits">
          {hits.contacts?.slice(0, 5).map((c) => (
            <button key={c.id} className="btn small secondary" onClick={() => link({ contact_id: c.id })}>
              {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email}
            </button>
          ))}
          {hits.opportunities?.slice(0, 5).map((o) => (
            <button key={o.id} className="btn small secondary" onClick={() => link({ deal_id: o.id })}>
              {o.name}
            </button>
          ))}
          {!hits.contacts?.length && !hits.opportunities?.length && <span className="muted small">Nenhum resultado encontrado.</span>}
        </div>
      )}
    </div>
  );
}

export function OfficeFile({ id }: { id: string }) {
  const session = useSession();
  const file = useLoad<OfficeDetail>(() => api.get(`/api/office/files/${id}`), [id]);
  const status = useLoad<OfficeStatus>(() => api.get('/api/office/status'), []);
  const folders = useLoad<OfficeFolder[]>(() => api.get('/api/office/folders'), []);

  const [mode, setMode] = useState<Mode>('closed');
  const [tab, setTab] = useState('versions');
  const [organize, setOrganize] = useState(false);

  const editor = useRef<EditorHandle>(null);
  const upload = useRef<HTMLInputElement>(null);
  const openBy = useOpenBy(id);

  const f = file.data;
  const s = status.data;
  const lock = f?.lock ?? null;
  const mine = !!lock && lock.user_id === session.user.id;
  const lockedByOther = lock && !mine ? lock.user_name : null;

  const reload = useCallback(() => void file.reload(), [file.reload]);

  useEffect(() => {
    if (mode !== 'edit' || !s) return;
    const renew = setInterval(() => {
      api.post(`/api/office/files/${id}/lock`).catch((e) => {
        if (e instanceof ApiError && e.status === 423) {
          toastError(e);
          setMode('read');
        }
      });
    }, s.lock_renew_ms);
    const release = () => {
      void fetch(`/api/office/files/${id}/lock`, { method: 'DELETE', keepalive: true, headers: { 'x-pghl': '1', 'x-location-id': currentLocation() } });
    };
    window.addEventListener('pagehide', release);
    return () => {
      clearInterval(renew);
      window.removeEventListener('pagehide', release);
      release();
    };
  }, [mode, id, s]);

  if (file.error) return <p className="error">{file.error}</p>;
  if (!f || !s) return <Spinner />;

  const startEdit = async () => {
    try {
      await api.post(`/api/office/files/${id}/lock`);
      setMode('edit');
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 423 && confirmAsk(`${e.message}\n\nAbrir em modo somente leitura agora?`)) {
        setMode('read');
      } else if (!(e instanceof ApiError && e.status === 423)) {
        toastError(e);
      }
    }
  };

  const done = () => {
    setMode('closed');
    setTimeout(reload, 300);
  };

  const uploadVersion = async (list: FileList | null) => {
    const one = list?.[0];
    if (upload.current) upload.current.value = '';
    if (!one) return;
    try {
      await postBytes(`/api/office/files/${id}/versions`, one, { message: `Nova versão enviada: ${one.name}` });
      toast('Nova versão enviada com sucesso');
      reload();
    } catch (e) {
      toastError(e);
    }
  };

  const exportPdf = async () => {
    const r = await act(() => api.post<{ id: string }>(`/api/office/files/${id}/export-pdf`, {}), 'PDF gerado com sucesso');
    if (r) navigate(`office/${r.id}`);
  };

  const remove = async () => {
    if (!(await confirmDialog(`Excluir "${f.name}" com todas as versões? Isso não pode ser desfeito.`, { danger: true, confirm: 'Excluir' }))) return;
    if (await act(() => api.del(`/api/office/files/${id}`), 'Arquivo excluído')) navigate('office');
  };

  const editorReady = !!s.editors[f.kind];
  const others = openBy.filter((p) => p.user_id !== session.user.id);
  const rawUrl = `/api/office/files/${id}/raw?locationId=${encodeURIComponent(currentLocation())}`;
  const cat = getFileCategory(f.kind);

  const tabs: [string, string][] = [
    ['versions', 'Versões'],
    ['comments', 'Comentários'],
    ['links', 'Vínculos'],
    ['ai', 'Agente IA'],
  ];

  return (
    <div className={`of-page of-file${mode !== 'closed' ? ' editing' : ''}`}>
      <div className="of-head">
        <Link to="office" className="btn small secondary" label="Voltar para todos os arquivos">
          <ArrowLeft size={14} aria-hidden="true" /> Todos os arquivos
        </Link>
        <h1 className="of-title">
          <KindIcon kind={f.kind} size={24} /> {f.name}
          <button className="icon-btn" onClick={() => setOrganize(true)} aria-label="Renomear" title="Renomear">
            <Pencil size={15} aria-hidden="true" />
          </button>
        </h1>
        <span className="of-meta">
          <Badge>{`v${f.version}`}</Badge>
          {f.folder && (
            <span className="of-badge-tag of-badge-folder">
              Pasta: {f.folder}
            </span>
          )}
          {f.wiki_page_title && (
            <span className="of-badge-tag of-badge-wiki">
              Wiki: {f.wiki_page_title}
            </span>
          )}
          {lock && (
            <Badge tone={mine ? 'green' : 'yellow'}>
              {mine ? 'Em edição por você' : `${lock.user_name} está editando`}
            </Badge>
          )}
          <Faces list={others} label={`Aberto agora por ${others.map((p) => p.name).join(', ')}`} />
        </span>
        <div className="of-actions">
          {mode === 'closed' && editorReady && (
            <>
              <button className="btn" onClick={startEdit} disabled={!!lockedByOther} data-tour="office-edit">
                <Pencil size={16} aria-hidden="true" /> Editar no navegador
              </button>
              <button className="btn secondary" onClick={() => setMode('read')}>
                <Lock size={16} aria-hidden="true" /> Abrir leitura
              </button>
            </>
          )}
          {mode === 'edit' && (
            <>
              <button className="btn" onClick={() => editor.current?.save()} title="Salvar nova versão (Ctrl+S)">
                <Save size={16} aria-hidden="true" /> Salvar
              </button>
              <button className="btn secondary" onClick={done}>
                Concluir
              </button>
            </>
          )}
          {mode === 'read' && (
            <button className="btn secondary" onClick={done}>
              Fechar
            </button>
          )}
          <a
            className="btn secondary"
            href={`/api/office/files/${id}/download?locationId=${encodeURIComponent(currentLocation())}`}
            download
            title="Baixar arquivo diretamente"
          >
            <Download size={16} aria-hidden="true" /> Baixar
          </a>
          <button className="btn secondary" onClick={() => setOrganize(true)} title="Renomear, mover de pasta ou vincular à Wiki">
            <Settings2 size={16} aria-hidden="true" /> Organizar
          </button>
          <button className="btn secondary" onClick={() => upload.current?.click()} disabled={!!lockedByOther} title="Enviar nova versão deste arquivo">
            <Upload size={16} aria-hidden="true" /> Nova versão
          </button>
          <input
            ref={upload}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(e) => void uploadVersion(e.target.files)}
            aria-label="Carregar nova versão"
          />
          {f.kind !== 'pdf' && s.engines[f.kind] && (
            <button className="btn secondary" onClick={exportPdf}>
              <FileDown size={16} aria-hidden="true" /> Exportar PDF
            </button>
          )}
          <button className="btn secondary danger-text" onClick={remove} disabled={!!lockedByOther} aria-label="Excluir arquivo">
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="of-body">
        <div className="of-main">
          {mode !== 'closed' && editorReady ? (
            <OfficeEditor ref={editor} file={f} status={s} readonly={mode === 'read'} onSaved={reload} onExported={() => toast('Arquivo exportado')} />
          ) : cat === 'pdf' ? (
            <div className="of-preview-wrap of-preview-pdf">
              <OfficePdfPreview url={rawUrl} name={f.name} />
              <a className="btn small secondary of-open-full" href={rawUrl} target="_blank" rel="noopener">
                <ExternalLink size={14} aria-hidden="true" /> Abrir em tela cheia
              </a>
            </div>
          ) : cat === 'image' ? (
            <div className="of-preview-wrap">
              <img className="of-preview-img" src={rawUrl} alt={f.name} />
            </div>
          ) : cat === 'audio' ? (
            <div className="of-preview-wrap">
              <div className="of-audio-card card">
                <KindIcon kind={f.kind} size={54} />
                <h3>{f.name}</h3>
                <p className="muted small">{sizeLabel(f.size)} · Versão v{f.version}</p>
                <audio controls src={rawUrl} style={{ width: '100%', marginTop: 8 }}>
                  Seu navegador não suporta reprodução de áudio.
                </audio>
              </div>
            </div>
          ) : f.kind === 'txt' || f.kind === 'md' || f.kind === 'csv' ? (
            <TextPreview fileId={id} />
          ) : (
            <div className="of-placeholder card">
              <KindIcon kind={f.kind} size={52} />
              <h3 style={{ margin: '12px 0 4px' }}>{f.name}</h3>
              <p className="muted small">
                Versão v{f.version} · {sizeLabel(f.size)} · Modificado {ago(f.updated_at)} por {f.updated_by_name}
              </p>
              <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                <a className="btn" href={`/api/office/files/${id}/download?locationId=${encodeURIComponent(currentLocation())}`} download>
                  <Download size={16} /> Baixar arquivo
                </a>
                {editorReady && (
                  <button className="btn secondary" onClick={startEdit}>
                    <Pencil size={16} /> Editar no navegador
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="of-side">
          <Tabs tabs={tabs} value={tab} onChange={setTab} />
          {tab === 'versions' && <Versions file={f} onChange={reload} />}
          {tab === 'comments' && <Comments file={f} />}
          {tab === 'links' && (
            <LinksPanel file={f} onChange={reload} onOrganize={() => setOrganize(true)} />
          )}
          {tab === 'ai' && <AiBox file={f} status={s} lockedByOther={lockedByOther} />}
        </div>
      </div>

      {organize && <OrganizeDialog file={f} folders={folders.data ?? []} onClose={() => setOrganize(false)} onDone={reload} />}
    </div>
  );
}
