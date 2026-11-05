import type { App, Module } from '../core/app.js';
import { parseRows } from '../core/db.js';
import { HttpError, bad, html, notFound, str, type Ctx } from '../core/http.js';
import { publicPage } from '../core/page.js';
import { escapeHtml } from '../core/template.js';
import { id, now, sha256, token } from '../core/util.js';
import type { Tool } from './mcp.js';

/**
 * Aprovação de Conteúdo, Roteiros e Vídeos por Link Mágico.
 * Permite validar roteiros (apenas texto/copy antes de gravar), vídeos (Loom, YouTube, Drive, MP4) ou artes
 * através de um link seguro enviado ao cliente sem necessidade de login.
 * Dispara evento 'social.approval' para automações e notificações da equipe.
 */

const DAYS = 30;
type Status = 'pending' | 'approved' | 'changes' | 'rejected' | 'scheduled';
const LABEL: Record<Status, string> = {
  pending: 'Aguardando aprovação',
  approved: 'Aprovado',
  changes: 'Ajuste solicitado',
  rejected: 'Recusado',
  scheduled: 'Aprovado e agendado',
};

function renderVideoPlayer(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();

  // Loom: loom.com/share/xxx or loom.com/embed/xxx
  const loomMatch = trimmed.match(/loom\.com\/(?:share|embed)\/([a-zA-Z0-9_-]+)/);
  if (loomMatch) {
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;margin:14px 0;background:#000;box-shadow:0 4px 12px rgba(0,0,0,0.08);">
      <iframe src="https://www.loom.com/embed/${loomMatch[1]}" frameborder="0" webkitallowfullscreen mozallowfullscreen allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;"></iframe>
    </div>`;
  }

  // YouTube: watch?v=xxx, youtu.be/xxx, shorts/xxx
  const ytMatch = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
  if (ytMatch) {
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;margin:14px 0;background:#000;box-shadow:0 4px 12px rgba(0,0,0,0.08);">
      <iframe src="https://www.youtube-nocookie.com/embed/${ytMatch[1]}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;"></iframe>
    </div>`;
  }

  // Vimeo: vimeo.com/xxx
  const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;margin:14px 0;background:#000;box-shadow:0 4px 12px rgba(0,0,0,0.08);">
      <iframe src="https://player.vimeo.com/video/${vimeoMatch[1]}" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;"></iframe>
    </div>`;
  }

  // Google Drive: drive.google.com/file/d/xxx
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;margin:14px 0;background:#000;box-shadow:0 4px 12px rgba(0,0,0,0.08);">
      <iframe src="https://drive.google.com/file/d/${driveMatch[1]}/preview" style="position:absolute;top:0;left:0;width:100%;height:100%;border:none;" allow="autoplay"></iframe>
    </div>`;
  }

  // Direct MP4 / WebM / MOV
  if (/\.(mp4|webm|mov)(\?.*)?$/i.test(trimmed)) {
    return `<div style="margin:14px 0;border-radius:12px;overflow:hidden;background:#000;">
      <video controls src="${escapeHtml(trimmed)}" style="width:100%;max-height:480px;display:block;border-radius:12px;"></video>
    </div>`;
  }

  // Generic video link button
  return `<div style="margin:14px 0;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
    <span style="font-size:14px;color:#334155;font-weight:600;">🎬 Vídeo de Produção Anexado</span>
    <a href="${escapeHtml(trimmed)}" target="_blank" rel="noopener noreferrer" class="btn secondary" style="padding:8px 14px;font-size:13px;text-decoration:none;border-radius:8px;">▶ Assistir Vídeo Externo</a>
  </div>`;
}

export const socialApprovalModule: Module = {
  name: 'social-approval',
  migrations: [
    [
      '001-init',
      `CREATE TABLE social_approval_links (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE, title TEXT NOT NULL DEFAULT '', created_by TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
      );
      CREATE TABLE social_approvals (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        link_id TEXT NOT NULL REFERENCES social_approval_links(id) ON DELETE CASCADE,
        content TEXT NOT NULL, integration_ids TEXT NOT NULL DEFAULT '[]', upload_ids TEXT NOT NULL DEFAULT '[]', publish_at TEXT,
        status TEXT NOT NULL DEFAULT 'pending', reviewer TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '',
        post_id TEXT, decided_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE INDEX social_approvals_loc ON social_approvals(location_id, created_at);
      CREATE INDEX social_approvals_link ON social_approvals(link_id);`,
    ],
    [
      '002-video-title-type',
      `ALTER TABLE social_approvals ADD COLUMN title TEXT NOT NULL DEFAULT '';
       ALTER TABLE social_approvals ADD COLUMN video_url TEXT NOT NULL DEFAULT '';
       ALTER TABLE social_approvals ADD COLUMN item_type TEXT NOT NULL DEFAULT 'script';`,
    ],
    [
      '003-link-token',
      `ALTER TABLE social_approval_links ADD COLUMN token TEXT NOT NULL DEFAULT '';`,
    ],
  ],
  register(app: App) {
    const { db, router } = app;
    const rows = (where: string, ...args: any[]): any[] => parseRows(db.all(`SELECT a.*, l.title AS link_title, l.expires_at, l.token AS link_token FROM social_approvals a JOIN social_approval_links l ON l.id = a.link_id WHERE ${where} ORDER BY a.created_at`, ...args), ['integration_ids', 'upload_ids']);
    const out = (a: any) => ({
      ...a,
      title: a.title ?? '',
      video_url: a.video_url ?? '',
      item_type: a.item_type ?? (a.video_url ? 'video' : Array.isArray(a.upload_ids) && a.upload_ids.length ? 'image' : 'script'),
      status_label: LABEL[a.status as Status] ?? a.status,
      link_token: a.link_token || '',
      review_url: a.link_token ? `${app.baseUrl()}/social-review/${a.link_token}` : '',
    });

    /** Hands an approved post to the social planner; on failure the reason is kept and the post stays approved. */
    const schedule = async (a: any): Promise<void> => {
      if (!app.services.socialPost) {
        db.run("UPDATE social_approvals SET error = ?, updated_at = ? WHERE id = ?", 'Social Planner não disponível', now(), a.id);
        return;
      }
      try {
        const future = a.publish_at && new Date(a.publish_at).getTime() > Date.now() + 120_000;
        const post = await app.services.socialPost(a.location_id, { integrationIds: a.integration_ids, content: a.content, type: future ? 'schedule' : 'draft', date: a.publish_at ?? undefined, uploadIds: a.upload_ids, source: 'Kunden-Freigabe' });
        db.run("UPDATE social_approvals SET status = 'scheduled', post_id = ?, error = '', updated_at = ? WHERE id = ?", post?.id ?? null, now(), a.id);
      } catch (e) {
        db.run('UPDATE social_approvals SET error = ?, updated_at = ? WHERE id = ?', String((e as Error).message).slice(0, 300), now(), a.id);
      }
    };

    // --- team side -----------------------------------------------------------------------------------------------------------
    router.get('/api/social-approvals', 'location', (ctx) => rows('a.location_id = ?', ctx.locationId).reverse().slice(0, 200).map(out));
    /** `{ title?, posts: [{ title?, item_type?, video_url?, content, integration_ids?, date?, upload_ids? }] }` (or one post's fields directly) → one link for all. */
    router.post('/api/social-approvals', 'location', (ctx) => {
      if (ctx.scope === 'read') throw new HttpError(403, 'Apenas permissão de leitura');
      const list: any[] = Array.isArray(ctx.body?.posts) ? ctx.body.posts : [ctx.body ?? {}];
      if (!list.length || list.length > 30) throw bad('1 a 30 itens por link de aprovação');
      const posts = list.map((p, i) => {
        const title = str(p?.title, `Título (Item ${i + 1})`, { max: 150 }) || '';
        const item_type = str(p?.item_type, 'Tipo', { max: 30 }) || 'script';
        const video_url = str(p?.video_url, 'URL do vídeo', { max: 1000 }) || '';
        const content = str(p?.content, `Texto/Roteiro (Item ${i + 1})`, { required: true, max: 63_000 });
        const integration_ids = Array.isArray(p?.integration_ids) ? p.integration_ids.map(String).slice(0, 20) : [];
        const date = p?.date ? new Date(String(p.date)) : null;
        if (date && Number.isNaN(date.getTime())) throw bad(`Data/horário inválido (Item ${i + 1})`);
        return {
          title,
          item_type,
          video_url,
          content,
          integration_ids,
          upload_ids: Array.isArray(p?.upload_ids) ? p.upload_ids.map(String).slice(0, 4) : [],
          publish_at: date ? date.toISOString() : null,
        };
      });
      const raw = token(24);
      const link = { id: id(), location_id: ctx.locationId, token: raw, token_hash: sha256(raw), title: String(ctx.body?.title ?? '').trim().slice(0, 120), created_by: ctx.user?.id ?? null, created_at: now(), expires_at: new Date(Date.now() + DAYS * 864e5).toISOString() };
      db.tx(() => {
        db.insert('social_approval_links', link);
        for (const p of posts) db.insert('social_approvals', { id: id(), location_id: ctx.locationId, link_id: link.id, ...p, status: 'pending', created_at: now(), updated_at: now() });
      });
      return { url: `${app.baseUrl()}/social-review/${raw}`, expires_at: link.expires_at, approvals: rows('a.link_id = ?', link.id).map(out) };
    });
    router.post('/api/social-approvals/:id/schedule', 'location', async (ctx) => {
      const a = rows('a.id = ? AND a.location_id = ?', ctx.params.id, ctx.locationId)[0];
      if (!a) throw notFound('Aprovação não encontrada');
      if (a.status !== 'approved') throw bad('Apenas materiais aprovados podem ser agendados');
      await schedule(a);
      return out(rows('a.id = ?', a.id)[0]);
    });
    router.delete('/api/social-approvals/:id', 'location', (ctx) => {
      if (!db.run('DELETE FROM social_approvals WHERE id = ? AND location_id = ?', ctx.params.id, ctx.locationId).changes) throw notFound('Aprovação não encontrada');
      db.run('DELETE FROM social_approval_links WHERE location_id = ? AND id NOT IN (SELECT link_id FROM social_approvals)', ctx.locationId);
      return { ok: true };
    });

    // --- client side (no login) -------------------------------------------------------------------------------------------------
    const linkOf = (raw: string) => {
      const l = db.get<any>('SELECT * FROM social_approval_links WHERE token_hash = ?', sha256(String(raw ?? '')));
      return l && l.expires_at > now() ? l : undefined;
    };
    const fmt = (iso: string | null, tz: string) => (iso ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz }).format(new Date(iso)) : '');

    const formatScriptContent = (raw: string): string => {
      let text = escapeHtml(raw);
      // Strip leading redundant heading if present
      text = text.replace(/^##\s+.*?(?:\r?\n)+/i, '');

      // Code blocks (e.g. captions / spoken scripts)
      text = text.replace(/```(?:text)?\s*([\s\S]*?)```/g, (_m, code) => {
        return `<div style="background:#0f172a;color:#f8fafc;padding:16px 18px;border-radius:10px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13.5px;line-height:1.7;margin:12px 0;white-space:pre-wrap;border-left:4px solid #C9A227;box-shadow:inset 0 1px 3px rgba(0,0,0,0.4);">${code.trim()}</div>`;
      });

      // Blockquotes (> hook or highlight)
      text = text.replace(/(?:^|\n)&gt;\s*([\s\S]*?)(?=\n\n|\n[^\s&]|$)/g, (_m, quote) => {
        return `\n<div style="background:#fffbeb;border-left:4px solid #C9A227;padding:12px 18px;border-radius:8px;margin:12px 0;font-size:15px;color:#92400e;font-weight:600;line-height:1.6;">${quote.trim()}</div>\n`;
      });

      // Headings (###)
      text = text.replace(/(?:^|\n)###\s*(.+?)(?=\n|$)/g, (_m, heading) => {
        return `\n<div style="font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#854d0e;background:#fef3c7;padding:4px 10px;border-radius:6px;display:inline-block;margin:16px 0 8px;border:1px solid #fde68a;">${heading.trim()}</div>\n`;
      });

      // Bold
      text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

      // Bullets
      text = text.replace(/(?:^|\n)\*\s+(.+?)(?=\n|$)/g, '\n<div style="display:flex;gap:8px;margin:4px 0 4px 6px;align-items:flex-start;"><span style="color:#C9A227;font-weight:bold;line-height:1.5;">•</span><span style="color:#334155;">$1</span></div>');

      return `<div style="font-size:14.5px;line-height:1.75;color:#1e293b;">${text.trim()}</div>`;
    };

    const reviewPage = (raw: string, l: any, notice = '') => {
      const loc = app.location(l.location_id);
      const tz = loc?.timezone || 'America/Sao_Paulo';
      const items = rows('a.link_id = ?', l.id);
      const cards = items
        .map((a, i) => {
          const done = a.status !== 'pending' && a.status !== 'changes';
          const isScript = a.item_type === 'script' || (!a.video_url && (!Array.isArray(a.upload_ids) || !a.upload_ids.length));
          const hasVideo = Boolean(a.video_url);
          const hasImages = Array.isArray(a.upload_ids) && a.upload_ids.length > 0;

          const typeBadge = hasVideo
            ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:99px;font-size:12px;font-weight:600;background:#ede9fe;color:#6d28d9;">🎬 Vídeo + Copy</span>'
            : hasImages
            ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:99px;font-size:12px;font-weight:600;background:#e0f2fe;color:#0369a1;">🖼️ Arte / Criativo</span>'
            : '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:99px;font-size:12px;font-weight:600;background:#fef3c7;color:#92400e;">📝 Roteiro para Gravação</span>';

          const statusColor = a.status === 'approved' || a.status === 'scheduled' ? '#059669' : a.status === 'changes' ? '#d97706' : a.status === 'rejected' ? '#dc2626' : '#64748b';
          const statusBg = a.status === 'approved' || a.status === 'scheduled' ? '#ecfdf5' : a.status === 'changes' ? '#fffbeb' : a.status === 'rejected' ? '#fef2f2' : '#f1f5f9';
          const statusBadge = `<span style="padding:4px 10px;border-radius:8px;font-size:12px;font-weight:700;background:${statusBg};color:${statusColor};border:1px solid ${statusColor}33;">${escapeHtml(LABEL[a.status as Status] ?? a.status)}</span>`;

          const videoPlayerHtml = hasVideo ? renderVideoPlayer(a.video_url) : '';

          const imgs = hasImages
            ? (a.upload_ids as string[])
                .map((u) => db.get<any>("SELECT file FROM uploads WHERE id = ? AND location_id = ? AND mime LIKE 'image/%'", u, l.location_id))
                .filter(Boolean)
                .map((u: any) => `<div style="margin-top:12px;"><img src="/uploads/${escapeHtml(u.file)}" alt="Material ${i + 1}" style="max-width:100%;border-radius:10px;display:block;border:1px solid #e2e8f0;box-shadow:0 2px 6px rgba(0,0,0,0.04);"></div>`)
                .join('')
            : '';

          const itemTitle = a.title ? escapeHtml(a.title) : `${isScript ? 'Roteiro' : 'Material'} ${i + 1}`;
          const dateStr = a.publish_at ? `<span style="font-size:13px;color:#64748b;">Previsto para: ${escapeHtml(fmt(a.publish_at, tz))}</span>` : '';

          return `<div class="card" style="margin-bottom:24px;border:1px solid #e2e8f0;border-radius:14px;padding:24px;background:#ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.03);">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;border-bottom:1px solid #f1f5f9;padding-bottom:12px;">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span style="font-size:11px;font-weight:700;padding:2px 8px;background:#C9A227;color:#000;border-radius:99px;">#${i + 1}</span>
      ${typeBadge}
      <h2 style="font-size:18px;font-weight:700;margin:0;color:#0f172a;">${itemTitle}</h2>
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      ${dateStr}
      ${statusBadge}
    </div>
  </div>

  ${videoPlayerHtml}

  <div style="margin-top:12px;">
    <div style="font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#64748b;margin-bottom:6px;">
      ${isScript ? '📄 Conteúdo do Roteiro:' : '💬 Texto / Copy:'}
    </div>
    <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:18px;">
      ${formatScriptContent(a.content)}
    </div>
  </div>

  ${imgs}

  ${a.note ? `<div style="margin-top:14px;padding:12px 14px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:6px;font-size:14px;color:#92400e;"><strong>💬 Observações registradas:</strong> ${escapeHtml(a.note)}</div>` : ''}

  ${done ? '' : `<form method="post" action="/social-review/${escapeHtml(raw)}/${escapeHtml(a.id)}" style="margin-top:20px;padding-top:16px;border-top:1px solid #f1f5f9;">
    <label for="n-${escapeHtml(a.id)}" style="font-size:13px;font-weight:600;color:#334155;margin-bottom:6px;display:block;">
      Observações ou sugestões no roteiro: <span style="font-weight:400;color:#94a3b8;">(obrigatório se solicitar alteração, opcional ao aprovar)</span>
    </label>
    <textarea id="n-${escapeHtml(a.id)}" name="note" rows="2" placeholder="Ex: Roteiro excelente! No gancho inicial sugiro mudar para..." style="width:100%;border-radius:8px;border:1px solid #cbd5e1;padding:10px;font-family:inherit;font-size:14px;margin-bottom:12px;box-sizing:border-box;"></textarea>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
      <button name="decision" value="approved" title="Aprovar (Freigeben)" style="background:#059669;color:#ffffff;border:none;border-radius:8px;padding:10px 20px;font-weight:600;cursor:pointer;font-size:14px;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 4px rgba(5,150,105,0.2);">
        ✓ Aprovar ${isScript ? 'Roteiro' : 'Material'} <span style="display:none">Freigeben</span>
      </button>
      <button name="decision" value="changes" class="secondary" style="background:#ffffff;color:#d97706;border:1px solid #fcd34d;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer;font-size:14px;">
        💬 Solicitar Ajustes
      </button>
      <button name="decision" value="rejected" class="secondary" style="background:#ffffff;color:#64748b;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;font-weight:500;cursor:pointer;font-size:13px;margin-left:auto;">
        ✕ Recusar
      </button>
    </div>
  </form>`}
</div>`;
        })
        .join('');

      const body = `<div class="wrap" style="max-width:760px;padding:32px 16px;">
  <div style="text-align:center;margin-bottom:28px;">
    <div style="display:inline-block;padding:4px 12px;background:#fef3c7;color:#92400e;border-radius:99px;font-size:12px;font-weight:700;margin-bottom:10px;letter-spacing:0.04em;">PORTAL DE APROVAÇÃO</div>
    <h1 style="font-size:26px;font-weight:800;color:#0f172a;margin:0 0 8px;">${escapeHtml(l.title || 'Roteiros e Materiais para Aprovação')}</h1>
    <p class="muted" style="font-size:15px;color:#64748b;margin:0;">${escapeHtml(loc?.name ?? 'luminus')} preparou estes conteúdos para sua validação. Revise e confirme abaixo sem precisar de login.</p>
    ${notice ? `<div style="margin-top:16px;padding:12px 16px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:10px;font-size:14px;font-weight:600;" role="status">${escapeHtml(notice)}</div>` : ''}
  </div>
  ${cards || '<div class="card" style="text-align:center;padding:40px;"><p class="muted">Nenhum roteiro ou material pendente para este link.</p></div>'}
</div>`;

      const r = html(publicPage({
        title: l.title || 'Aprovação de Conteúdo',
        body,
        head: '<meta name="robots" content="noindex, nofollow"><style>.wrap{max-width:760px;} body{background:#f8fafc;}</style>',
        color: '#C9A227'
      }));
      r.headers['cache-control'] = 'no-store';
      r.headers['referrer-policy'] = 'no-referrer';
      return r;
    };
    const gone = () => html(publicPage({
      title: 'Link expirado',
      body: '<div class="wrap" style="text-align:center;padding:40px;"><div class="card"><h1>Link expirado</h1><p class="muted">Este link de aprovação expirou ou foi removido. Solicite um novo link à equipe.</p></div></div>',
      color: '#C9A227'
    }), 404);
    router.get('/social-review/:token', 'public', (ctx) => {
      const l = linkOf(ctx.params.token);
      return l ? reviewPage(ctx.params.token, l) : gone();
    });
    router.post('/social-review/:token/:id', 'public', async (ctx: Ctx) => {
      const l = linkOf(ctx.params.token);
      if (!l) return gone();
      const a = rows('a.id = ? AND a.link_id = ?', ctx.params.id, l.id)[0];
      if (!a) return reviewPage(ctx.params.token, l, 'Material não encontrado.');
      const decision = String(ctx.body?.decision ?? '') as Status;
      if (!['approved', 'changes', 'rejected'].includes(decision)) return reviewPage(ctx.params.token, l, 'Por favor, selecione uma decisão.');
      if (a.status !== 'pending' && a.status !== 'changes') return reviewPage(ctx.params.token, l, 'Este item já foi decidido anteriormente.');
      const note = String(ctx.body?.note ?? '').trim().slice(0, 1000);
      db.run('UPDATE social_approvals SET status = ?, note = ?, decided_at = ?, updated_at = ? WHERE id = ?', decision, note, now(), now(), a.id);
      app.events.emit(l.location_id, 'social.approval', { approvalId: a.id, decision, note });
      if (decision === 'approved') await schedule({ ...a, status: 'approved' });

      // Notificar a equipe imediatamente sobre a aprovação ou pedido de ajuste
      const locName = app.location(l.location_id)?.name ?? '';
      const decisionTitle = decision === 'approved'
        ? `✓ Roteiro Aprovado pelo Cliente: ${a.title || 'Conteúdo'}`
        : decision === 'changes'
        ? `⚠️ Ajustes Solicitados no Roteiro: ${a.title || 'Conteúdo'}`
        : `✕ Roteiro Recusado: ${a.title || 'Conteúdo'}`;
      const decisionBody = note ? `Feedback do cliente: "${note}"` : `Decisão registrada em ${locName}.`;

      void Promise.resolve(app.services.pushNotify?.({
        locationId: l.location_id,
        kind: 'tasks',
        title: `${decisionTitle}${locName ? ` · ${locName}` : ''}`,
        body: decisionBody,
        url: '/app/approvals',
        tag: `approval-${a.id}`
      })).catch(() => undefined);
      return reviewPage(
        ctx.params.token,
        l,
        decision === 'approved'
          ? '✓ Material aprovado com sucesso! Já notificamos a equipe de produção.'
          : decision === 'changes'
          ? 'Anotado! Recebemos sua solicitação de ajuste e a equipe já vai revisar.'
          : 'Material marcado como recusado.'
      );
    });

    // --- MCP ---------------------------------------------------------------------------------------------------------------------
    const TOOLS: Tool[] = [
      {
        name: 'ghl_social_approval_list',
        title: 'Social-Freigaben anzeigen',
        description: 'Listet Social-Posts, die per Magic-Link beim Kunden zur Freigabe liegen, mit Status (pending, approved, changes, rejected, scheduled) und Anmerkung des Kunden.',
        inputSchema: { type: 'object', properties: { location_id: { type: 'string' } }, required: ['location_id'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
        untrusted: true,
        run: (call, a) => call.api('GET', '/api/social-approvals', { location: a.location_id }),
      },
      {
        name: 'ghl_social_approval_create',
        title: 'Social-Posts zur Freigabe schicken',
        description: 'Legt einen Freigabe-Link für einen oder mehrere Social-Posts an (ohne Login für den Kunden). Gibt die URL zurück – sie wird nicht automatisch verschickt. Freigegebene Posts werden über den Social Planner eingeplant.',
        inputSchema: {
          type: 'object',
          properties: {
            location_id: { type: 'string' },
            title: { type: 'string' },
            posts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  item_type: { type: 'string' },
                  video_url: { type: 'string' },
                  content: { type: 'string' },
                  integration_ids: { type: 'array', items: { type: 'string' } },
                  upload_ids: { type: 'array', items: { type: 'string' } },
                  date: { type: 'string', description: 'ISO-Zeitpunkt' },
                },
                required: ['content'],
              },
            },
          },
          required: ['location_id', 'posts'],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
        run: (call, a) => call.api('POST', '/api/social-approvals', { location: a.location_id, body: { title: a.title, posts: a.posts } }),
      },
    ];
    app.services.mcpTools = [...(app.services.mcpTools ?? []), ...TOOLS];
  },
};
