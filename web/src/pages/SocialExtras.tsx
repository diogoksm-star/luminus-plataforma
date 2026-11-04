// luminus-native-pt: portal de aprovacao de roteiros, videos e criativos
import { useState } from 'react';
import { api, dt } from '../api';
import { useT } from '../i18n';
import { MoreFields } from '../areas/fields';
import { Badge, Check, Empty, Field, Input, Modal, Select, Spinner, Textarea, act, confirmAsk, toast, useLoad } from '../ui';

/**
 * Social Planner → Freigaben (client approval by magic link, modules/social-approval.ts) and → Evergreen (categories of reusable
 * posts on a weekly plan, modules/social-queues.ts) – docs/social-planner.md.
 */

const STATUS_TONE: Record<string, 'gray' | 'green' | 'red' | 'yellow' | 'blue'> = {
  pending: 'yellow',
  approved: 'green',
  scheduled: 'green',
  changes: 'yellow',
  rejected: 'red',
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Aguardando aprovação',
  approved: 'Aprovado',
  changes: 'Ajuste solicitado',
  rejected: 'Recusado',
  scheduled: 'Aprovado e agendado',
};

type PostItemForm = {
  title: string;
  item_type: 'script' | 'video' | 'image';
  content: string;
  video_url: string;
  upload_ids: string[];
  uploads: any[];
  date: string;
};

function ChannelPicks({ channels, value, onChange }: { channels: any[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
      {channels.map((c) => (
        <Check key={c.id} checked={value.includes(c.id)} onChange={(on) => onChange(on ? [...value, c.id] : value.filter((x) => x !== c.id))} label={`${c.name} (${c.label})`} />
      ))}
    </div>
  );
}

export function SocialExtras({ tab, channels }: { tab: string; channels: any[] }) {
  return tab === 'approvals' ? <SocialApprovals channels={channels || []} /> : <SocialQueues channels={channels || []} />;
}

function SocialApprovals({ channels }: { channels: any[] }) {
  const list = useLoad(() => api.get<any[]>('/api/social-approvals'), []);
  const [form, setForm] = useState<null | {
    title: string;
    posts: PostItemForm[];
    integration_ids: string[];
  }>(null);
  const [link, setLink] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');

  const parseBulkMarkdown = (raw: string) => {
    if (!raw.trim()) return;

    // Extract Title from markdown heading if available
    const headerMatch = raw.match(/^#\s+(.+)$/m);
    const suggestedTitle = headerMatch ? headerMatch[1].replace(/[✈️|*]/g, '').trim() : '';

    let parts = raw.split(/\n(?=##\s+.*?ROTEIRO\s+\d+)/i);
    if (parts.length <= 1) {
      parts = raw.split(/\n(?=##\s+)/);
    }
    if (parts.length <= 1) {
      parts = raw.split(/\n---\n/);
    }

    const extracted: PostItemForm[] = [];
    for (const part of parts) {
      let trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('# ') || trimmed.includes('Visão Geral')) continue;

      // Cut off any appendix or footer instructions like 'Como Funciona'
      trimmed = trimmed.split(/\n(?=##\s+.*?Como Funciona)/i)[0].trim();
      trimmed = trimmed.replace(/---+\s*$/, '').trim();

      const lines = trimmed.split('\n');
      const firstLine = lines[0].replace(/^#+\s*/, '').trim();
      if (!firstLine || (parts.length > 2 && !/ROTEIRO/i.test(firstLine) && extracted.length === 0)) continue;

      let title = firstLine;
      if (title.length > 120) title = title.slice(0, 117) + '...';

      let item_type: 'script' | 'video' | 'image' = 'script';
      if (/carrossel|lâmina|imagem|arte/i.test(title) || /carrossel|lâmina/i.test(trimmed)) {
        item_type = 'image';
      } else if (/vídeo falado|vídeo tela verde|tela verde|vídeo/i.test(title)) {
        item_type = 'video';
      }

      extracted.push({
        title,
        item_type,
        content: trimmed,
        video_url: '',
        upload_ids: [],
        uploads: [],
        date: '',
      });
    }

    if (extracted.length > 0) {
      setForm((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          title: prev.title || suggestedTitle || 'Pacote de 06 Roteiros — Arven Travel',
          posts: extracted,
        };
      });
      setShowBulk(false);
      setBulkText('');
      toast(`✓ ${extracted.length} roteiros importados com sucesso!`);
    } else {
      toast('Não foi possível identificar roteiros no texto informado.');
    }
  };

  const uploadImage = async (itemIdx: number, files: FileList) => {
    for (const file of [...files].slice(0, 4)) {
      const data = await new Promise<string>((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.readAsDataURL(file);
      });
      const res = await act(() => api.post('/api/uploads', { name: file.name, data }));
      if (res) {
        setForm((prev) => {
          if (!prev) return prev;
          const posts = prev.posts.map((p, idx) => {
            if (idx !== itemIdx) return p;
            return {
              ...p,
              upload_ids: [...p.upload_ids, res.id],
              uploads: [...p.uploads, res],
            };
          });
          return { ...prev, posts };
        });
      }
    }
  };

  const removeImage = (itemIdx: number, uploadId: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      const posts = prev.posts.map((p, idx) => {
        if (idx !== itemIdx) return p;
        return {
          ...p,
          upload_ids: p.upload_ids.filter((id) => id !== uploadId),
          uploads: p.uploads.filter((u) => u.id !== uploadId),
        };
      });
      return { ...prev, posts };
    });
  };

  const create = async () => {
    if (!form) return;
    const validPosts = form.posts.filter((p) => p.content.trim());
    if (!validPosts.length) return;
    const r = await act(() =>
      api.post('/api/social-approvals', {
        title: form.title,
        posts: validPosts.map((p) => ({
          title: p.title || undefined,
          item_type: p.item_type || 'script',
          video_url: p.video_url || undefined,
          content: p.content,
          integration_ids: form.integration_ids,
          upload_ids: p.upload_ids,
          date: p.date ? new Date(p.date).toISOString() : undefined,
        })),
      }),
    );
    if (r) {
      setForm(null);
      setLink(r.url);
      list.reload();
      toast('Link de aprovação gerado com sucesso!');
    }
  };

  return (
    <div className="card" data-tour="social-approvals">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: 'var(--text)' }}>Central de Aprovação de Roteiros & Criativos</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Envie roteiros (para gravação) ou copies com vídeo e arte para validação do cliente via link seguro sem login.
          </p>
        </div>
        <button
          className="btn small"
          style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700 }}
          onClick={() => {
            setShowBulk(false);
            setForm({
              title: '',
              posts: [{ title: '', item_type: 'script', content: '', video_url: '', upload_ids: [], uploads: [], date: '' }],
              integration_ids: [],
            });
          }}
        >
          + Novo Lote para Aprovação
        </button>
      </div>

      {link && (
        <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: 12, padding: '16px 20px', marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
            <strong style={{ color: '#10b981', fontSize: 15 }}>✓ Link de Aprovação do Cliente Criado!</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn small"
                onClick={() => {
                  navigator.clipboard?.writeText(link).then(() => toast('Link copiado!'));
                }}
              >
                Copiar Link
              </button>
              <button
                className="btn small secondary"
                onClick={() => {
                  const msg = `Olá! Preparei os novos roteiros para sua validação. Você pode conferir e aprovar direto por este link (sem precisar de senha):\n\n${link}`;
                  navigator.clipboard?.writeText(msg).then(() => toast('Mensagem copiada para o WhatsApp!'));
                }}
              >
                Copiar p/ WhatsApp
              </button>
              <a href={link} target="_blank" rel="noreferrer" className="btn small secondary" style={{ textDecoration: 'none' }}>
                Abrir como Cliente ↗
              </a>
            </div>
          </div>
          <code style={{ overflowWrap: 'anywhere', fontSize: 13, color: '#34d399' }}>{link}</code>
        </div>
      )}

      <div style={{ marginTop: 20 }}>
        {!list.data ? (
          <Spinner />
        ) : !list.data.length ? (
          <Empty>Nenhum roteiro ou material enviado para aprovação ainda.</Empty>
        ) : (
          <table className="t">
            <thead>
              <tr>
                <th>Roteiro / Material</th>
                <th>Lote / Cliente</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((a) => {
                const badgeText = a.video_url ? '🎬 Vídeo' : a.upload_ids?.length ? '🖼️ Arte' : '📝 Roteiro';
                return (
                  <tr key={a.id}>
                    <td style={{ maxWidth: 460 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', background: 'rgba(201, 162, 39, 0.15)', border: '1px solid rgba(201, 162, 39, 0.3)', borderRadius: 99, color: 'var(--brand, #C9A227)' }}>
                          {badgeText}
                        </span>
                        <strong style={{ color: 'var(--text)' }}>{a.title || 'Roteiro sem título'}</strong>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', color: 'var(--muted)', fontSize: 13, lineHeight: 1.5, maxHeight: 68, overflow: 'hidden' }}>
                        {String(a.content).slice(0, 180)}...
                      </div>
                      {a.note && (
                        <div style={{ marginTop: 6, fontSize: 13, color: '#fbbf24', background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)', padding: '6px 10px', borderRadius: 6 }}>
                          💬 <strong>Feedback do cliente:</strong> "{a.note}"
                        </div>
                      )}
                      {a.error && a.status === 'approved' && <div className="small muted" style={{ marginTop: 4 }}>{a.error}</div>}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{a.link_title || 'Lote de aprovação'}</div>
                      <div className="muted small">
                        {a.publish_at ? `Previsto: ${dt(a.publish_at)}` : 'Data aberta'}
                      </div>
                    </td>
                    <td>
                      <Badge tone={STATUS_TONE[a.status] ?? 'gray'}>
                        {STATUS_LABEL[a.status] ?? a.status_label ?? a.status}
                      </Badge>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="actions" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        {a.status === 'approved' && a.integration_ids?.length > 0 && (
                          <button className="btn small" onClick={async () => (await act(() => api.post(`/api/social-approvals/${a.id}/schedule`))) && list.reload()}>
                            Agendar
                          </button>
                        )}
                        <button
                          className="btn small secondary"
                          title="Excluir aprovação"
                          onClick={async () => confirmAsk('Excluir este roteiro da aprovação?') && (await act(() => api.del(`/api/social-approvals/${a.id}`))) && list.reload()}
                        >
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {form && (
        <Modal
          title="Novo Lote de Roteiros para Aprovação"
          onClose={() => setForm(null)}
          wide
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: 10 }}>
              <span className="muted small">Total: <strong>{form.posts.filter((p) => p.content.trim()).length}</strong> roteiro(s) preenchido(s)</span>
              <button
                className="btn"
                style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700 }}
                disabled={!form.posts.some((p) => p.content.trim())}
                onClick={create}
              >
                Gerar Link de Aprovação do Cliente
              </button>
            </div>
          }
        >
          <Field label="Identificação do Lote (visível no topo para o cliente)" hint="Ex: Pacote Oficial de 06 Roteiros — Arven Travel">
            <Input
              value={form.title}
              onChange={(v) => setForm({ ...form, title: v })}
              placeholder="Ex: Pacote de 06 Roteiros — Arven Travel"
              autoFocus
            />
          </Field>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '20px 0 12px', flexWrap: 'wrap', gap: 10, borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>
            <div>
              <strong style={{ fontSize: 15, color: 'var(--text)' }}>Materiais do Lote ({form.posts.length})</strong>
              <div className="muted small">Edite individualmente ou use a importação em lote para subir múltiplos roteiros de uma vez.</div>
            </div>
            <button
              type="button"
              className="btn small secondary"
              style={{ borderColor: 'var(--brand, #C9A227)', color: 'var(--brand, #C9A227)', fontWeight: 600 }}
              onClick={() => setShowBulk(!showBulk)}
            >
              ⚡ {showBulk ? 'Fechar Importador em Lote' : 'Subir Roteiros em Escala (.md)'}
            </button>
          </div>

          {showBulk && (
            <div style={{ background: 'var(--panel-alt, rgba(255,255,255,0.04))', border: '1px solid var(--brand, #C9A227)', borderRadius: 12, padding: 18, marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 15, color: 'var(--text)' }}>📋 Importar Roteiros em Escala</strong>
                  <div className="muted small" style={{ marginTop: 2 }}>Selecione um arquivo .md do computador ou cole o texto abaixo. Detecta os 6 roteiros, ganchos e legendas.</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="file"
                    accept=".md,.txt,.markdown"
                    id="bulk-file-md-upload"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (evt) => {
                        const raw = String(evt.target?.result || '');
                        parseBulkMarkdown(raw);
                      };
                      reader.readAsText(file);
                    }}
                  />
                  <label
                    htmlFor="bulk-file-md-upload"
                    className="btn small"
                    style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700, cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    📂 Carregar Arquivo .md
                  </label>
                </div>
              </div>
              <Textarea
                rows={7}
                value={bulkText}
                onChange={setBulkText}
                placeholder="Ou cole aqui o conteúdo do arquivo Markdown com os roteiros (separados por ## ROTEIRO)..."
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  className="btn small"
                  disabled={!bulkText.trim()}
                  onClick={() => parseBulkMarkdown(bulkText)}
                >
                  Processar e Importar Texto Colado
                </button>
              </div>
            </div>
          )}

          <div>
            {form.posts.map((p, i) => (
              <div
                key={i}
                style={{
                  background: 'var(--panel-alt, rgba(255, 255, 255, 0.03))',
                  border: '1px solid var(--line, rgba(255, 255, 255, 0.1))',
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', background: 'var(--brand, #C9A227)', color: '#000', borderRadius: 99 }}>
                      #{i + 1}
                    </span>
                    <strong style={{ fontSize: 15, color: 'var(--text)' }}>
                      {p.title || `Material #${i + 1}`}
                    </strong>
                  </div>
                  {form.posts.length > 1 && (
                    <button
                      type="button"
                      className="btn small secondary"
                      onClick={() => setForm({ ...form, posts: form.posts.filter((_, j) => j !== i) })}
                    >
                      Remover este
                    </button>
                  )}
                </div>

                <div className="grid2" style={{ marginBottom: 12 }}>
                  <Field label="Título do Conteúdo / Roteiro">
                    <Input
                      value={p.title}
                      onChange={(v) => setForm({ ...form, posts: form.posts.map((x, j) => (j === i ? { ...x, title: v } : x)) })}
                      placeholder="Ex: ROTEIRO 01 — Reels B-Roll (7 a 10s)"
                    />
                  </Field>
                  <Field label="Tipo de Material">
                    <Select
                      value={p.item_type}
                      onChange={(v) => setForm({ ...form, posts: form.posts.map((x, j) => (j === i ? { ...x, item_type: v as any } : x)) })}
                      options={[
                        ['script', '📝 Roteiro para Gravação (apenas texto/copy)'],
                        ['video', '🎬 Vídeo + Copy (Loom, YouTube, Drive, MP4)'],
                        ['image', '🖼️ Arte / Imagem + Copy'],
                      ]}
                    />
                  </Field>
                </div>

                {p.item_type === 'video' && (
                  <Field label="Link do Vídeo" hint="Suporta Loom, YouTube, Google Drive, Vimeo ou link direto MP4">
                    <Input
                      value={p.video_url}
                      onChange={(v) => setForm({ ...form, posts: form.posts.map((x, j) => (j === i ? { ...x, video_url: v } : x)) })}
                      placeholder="https://www.loom.com/share/... ou https://youtu.be/..."
                    />
                  </Field>
                )}

                {p.item_type === 'image' && (
                  <Field label="Upload de Imagens / Artes (até 4)">
                    <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      {p.uploads.map((img) => (
                        <span key={img.id} className="social-thumb" style={{ position: 'relative', display: 'inline-block' }}>
                          <img src={`/uploads/${img.file}`} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />
                          <button
                            type="button"
                            aria-label="Remover imagem"
                            onClick={() => removeImage(i, img.id)}
                            style={{ position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', borderRadius: '50%', width: 20, height: 20, border: 'none', cursor: 'pointer', lineHeight: '20px', padding: 0 }}
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                      {p.uploads.length < 4 && (
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/gif,image/webp"
                          multiple
                          onChange={(e) => e.target.files && uploadImage(i, e.target.files)}
                        />
                      )}
                    </div>
                  </Field>
                )}

                <Field
                  label={p.item_type === 'script' ? 'Texto do Roteiro (Copy)' : 'Texto / Legenda / Copy'}
                  hint="Você pode incluir Hook, Direção Visual, Legenda e CTA."
                >
                  <Textarea
                    rows={6}
                    value={p.content}
                    onChange={(v) => setForm({ ...form, posts: form.posts.map((x, j) => (j === i ? { ...x, content: v } : x)) })}
                    placeholder="Digite ou cole o roteiro completo aqui..."
                  />
                </Field>

                <div className="grid2">
                  <Field label="Data prevista (opcional)">
                    <Input
                      type="datetime-local"
                      value={p.date}
                      onChange={(v) => setForm({ ...form, posts: form.posts.map((x, j) => (j === i ? { ...x, date: v } : x)) })}
                    />
                  </Field>
                </div>
              </div>
            ))}

            <button
              type="button"
              className="btn small secondary"
              disabled={form.posts.length >= 30}
              onClick={() =>
                setForm({
                  ...form,
                  posts: [
                    ...form.posts,
                    { title: '', item_type: 'script', content: '', video_url: '', upload_ids: [], uploads: [], date: '' },
                  ],
                })
              }
            >
              + Adicionar outro roteiro ao lote
            </button>
          </div>

          {channels && channels.length > 0 && (
            <MoreFields id="social-approval-channels" values={form.integration_ids}>
              <Field label="Publicar automaticamente nas redes após aprovação (opcional)">
                <ChannelPicks channels={channels} value={form.integration_ids} onChange={(v) => setForm({ ...form, integration_ids: v })} />
              </Field>
            </MoreFields>
          )}
        </Modal>
      )}
    </div>
  );
}

function SocialQueues({ channels }: { channels: any[] }) {
  const t = useT('gaps');
  const list = useLoad(() => api.get<any[]>('/api/social-queues'), []);
  const [name, setName] = useState('');
  const [openId, setOpenId] = useState('');
  const add = async () => {
    const r = await act(() => api.post('/api/social-queues', { name, integration_ids: channels.slice(0, 1).map((c) => c.id), slots: [{ day: 'tue', time: '09:00' }, { day: 'thu', time: '17:00' }] }));
    if (r) {
      setName('');
      setOpenId(r.id);
      list.reload();
    }
  };
  if (!list.data) return <Spinner />;
  const open = list.data.find((q) => q.id === openId);
  return (
    <div className="card" data-tour="social-queues">
      <h2 style={{ marginTop: 0 }}>{t('Evergreen-Kategorien')}</h2>
      <p className="muted small">{t('Wiederverwendbare Posts, die automatisch zu festen Zeiten im Wechsel erscheinen – z. B. Tipps oder Kundenstimmen.')}</p>
      {list.data.length === 0 && <Empty>{t('Noch keine Kategorie.')}</Empty>}
      {list.data.map((q) => (
        <div key={q.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
          <div>
            <strong>{q.name}</strong> <span className="muted small">{t.plural(q.items.length, { one: '{n} Post', other: '{n} Posts' })}</span>{' '}
            {q.active ? <Badge tone="green">{t('aktiv')}</Badge> : <Badge>{t('pausiert')}</Badge>}
            {q.next_at && <span className="muted small"> · {t('nächster: {d}', { d: dt(q.next_at) })}</span>}
            {q.last_error && <div className="small muted">{q.last_error}</div>}
          </div>
          <button className="btn small secondary" onClick={() => setOpenId(q.id)}>
            {t('Bearbeiten')}
          </button>
        </div>
      ))}
      <div className="row" style={{ marginTop: 10 }}>
        <div style={{ width: 220 }}>
          <Input value={name} onChange={setName} placeholder={t('Neue Kategorie, z. B. Tipps')} aria-label={t('Name der Kategorie')} />
        </div>
        <button className="btn small" disabled={!name.trim()} onClick={add}>
          {t('+ Kategorie')}
        </button>
      </div>
      {open && <QueueModal q={open} channels={channels} onClose={() => setOpenId('')} onChanged={list.reload} />}
    </div>
  );
}

function QueueModal({ q, channels, onClose, onChanged }: { q: any; channels: any[]; onClose: () => void; onChanged: () => void }) {
  const t = useT('gaps');
  const [text, setText] = useState('');
  const [slot, setSlot] = useState({ day: 'mon', time: '09:00' });
  const preview = useLoad(() => api.get<any[]>(`/api/social-queues/${q.id}/preview`), [q.id, q.updated_at, q.items.length]);
  const patch = async (body: any, ok?: string) => (await act(() => api.patch(`/api/social-queues/${q.id}`, body), ok)) && onChanged();
  const days: [string, string][] = [
    ['mon', t('Mo')],
    ['tue', t('Di')],
    ['wed', t('Mi')],
    ['thu', t('Do')],
    ['fri', t('Fr')],
    ['sat', t('Sa')],
    ['sun', t('So')],
  ];
  const dayName = (d: string) => days.find((x) => x[0] === d)?.[1] ?? d;
  return (
    <Modal title={q.name} onClose={onClose} wide>
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <Check checked={q.active} onChange={(v) => patch({ active: v }, v ? t('Kategorie aktiv') : t('Kategorie pausiert'))} label={t('Automatisch posten')} />
        <button className="btn small secondary" disabled={!q.items.length} onClick={async () => (await act(() => api.post(`/api/social-queues/${q.id}/run`), t('Gepostet'))) && onChanged()}>
          {t('Nächsten jetzt posten')}
        </button>
      </div>
      <Field label={t('Kanäle')}>
        <ChannelPicks channels={channels} value={q.integration_ids} onChange={(v) => patch({ integration_ids: v })} />
      </Field>
      <Field label={t('Wochenplan')}>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {q.slots.map((s: any) => (
            <span key={s.day + s.time} className="badge gray">
              {dayName(s.day)} {s.time}{' '}
              <button className="icon-btn" aria-label={t('Zeit entfernen')} onClick={() => patch({ slots: q.slots.filter((x: any) => x !== s) })}>
                ✕
              </button>
            </span>
          ))}
        </div>
      </Field>
      <div className="row" style={{ gap: 6, alignItems: 'flex-end' }}>
        <Select value={slot.day} onChange={(v) => setSlot({ ...slot, day: v })} options={days} aria={t('Wochentag')} />
        <div style={{ width: 120 }}>
          <Input type="time" value={slot.time} onChange={(v) => setSlot({ ...slot, time: v })} aria-label={t('Uhrzeit')} />
        </div>
        <button className="btn small secondary" onClick={() => patch({ slots: [...q.slots, slot] })}>
          {t('+ Zeit')}
        </button>
      </div>
      <h3>{t('Posts')}</h3>
      {q.items.map((it: any) => (
        <div key={it.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={{ whiteSpace: 'pre-wrap', flex: 1 }}>
            {it.content} <span className="muted small">· {t.plural(it.used_count, { zero: 'noch nie gepostet', one: '{n}× gepostet', other: '{n}× gepostet' })}</span>
          </div>
          <button className="btn small secondary" aria-label={t('Post entfernen')} onClick={async () => confirmAsk(t('Post aus der Kategorie entfernen?')) && (await act(() => api.del(`/api/social-queues/${q.id}/items/${it.id}`))) && onChanged()}>
            ✕
          </button>
        </div>
      ))}
      <Field label={t('Neuer Post')}>
        <Textarea rows={3} value={text} onChange={setText} />
      </Field>
      <button className="btn small" disabled={!text.trim()} onClick={async () => (await act(() => api.post(`/api/social-queues/${q.id}/items`, { content: text }))) && (setText(''), onChanged())}>
        {t('Hinzufügen')}
      </button>
      <MoreFields id="social-queue-more" values={[q.recycle === false ? 'x' : '']}>
        <Check checked={q.recycle} onChange={(v) => patch({ recycle: v })} label={t('Wiederverwenden, wenn alle Posts einmal erschienen sind')} />
        {(preview.data ?? []).length > 0 && (
          <>
            <h3>{t('Die nächsten Termine')}</h3>
            <ul className="small">
              {preview.data!.map((p) => (
                <li key={p.at}>
                  {dt(p.at)} – {p.content || <span className="muted">{t('nichts mehr übrig')}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        <button className="btn small secondary" onClick={async () => confirmAsk(t('Kategorie „{n}“ löschen?', { n: q.name })) && (await act(() => api.del(`/api/social-queues/${q.id}`))) && (onClose(), onChanged())}>
          {t('Kategorie löschen')}
        </button>
      </MoreFields>
    </Modal>
  );
}
