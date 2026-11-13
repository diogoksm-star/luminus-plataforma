// luminus-native-pt: local business interface; never send to upstream translation services.
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { api, currentLocation, setLocation } from '../api';
import { serverText } from '../i18n';
import { Badge, Empty, Field, Input, Link, Modal, PageHead, Select, Spinner, useLoad } from '../ui';
import { TaskModal } from './PmTask';
import { formatStatusName, useQuery } from './PmKit';
import { crmLabel, filterOperationsTasks, OWNER_FIELD, ownerOf, ownerPatch } from './luminus-operations-model';
import './luminus-operations.css';

import { loadOperationsData, type OperationsData as Data, type OperationsTask } from './luminus-operations-data';
const QUEUES = ['Hoje', 'Próximos', 'Aguardando', 'A revisar'];

const loadOperations = () => loadOperationsData(currentLocation(), api.at);

export function LuminusOperations({ fallback }: { fallback?: ReactNode }) {
  const data = useLoad(loadOperations, []);
  const [params, setParams] = useQuery();
  const [creating, setCreating] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const filter = { project: params.get('project') ?? '', person: params.get('person') ?? '', state: params.get('state') ?? 'open', queue: params.get('queue') ?? '', query: params.get('q') ?? '' };
  const people = data.data?.config.people ?? [];
  const allTasks = data.data?.tasks ?? [];
  const clientId = params.get('client') ?? '';
  const tasks = clientId ? allTasks.filter(task => task.operations_location_id === clientId) : allTasks;
  const filtered = useMemo(() => filterOperationsTasks(tasks, filter, people), [tasks, people, filter.project, filter.person, filter.state, filter.queue, filter.query]);
  const activeProject = data.data?.projects.find(project => project.id === filter.project);
  const counts = useMemo(() => {
    const scope = tasks.filter(task => !task.done && (!filter.project || task.project_id === filter.project));
    return Object.fromEntries(people.map(person => [person.name, scope.filter(task => ownerOf(task, people) === person.name).length]));
  }, [tasks, people, filter.project]);

  async function update(task: OperationsTask, patch: object) {
    setBusy(current => new Set(current).add(task.id));
    setError('');
    try {
      await api.at(task.operations_location_id).patch(`/api/pm/tasks/${task.id}`, patch);
      await data.reload();
    } catch (cause) {
      setError(serverText(cause instanceof Error ? cause.message : 'Não foi possível salvar a tarefa.'));
    } finally { setBusy(current => { const next = new Set(current); next.delete(task.id); return next; }); }
  }

  if (!data.data) return data.error ? <Empty action={<button className="btn" onClick={() => void data.reload()}>Tentar novamente</button>}>{data.error}</Empty> : <Spinner />;
  if (!data.data.config.enabled) return <>{fallback ?? <Empty>Abra a lista de projetos para começar.</Empty>}</>;
  const config = data.data.config;
  const unavailable = data.data.unavailable;
  const activeClient = config.clients.find(client => client.location_id === clientId || (!clientId && client.project_id === filter.project));
  const projects = data.data.projects;
  const canAssign = data.data.fields.some(field => field.key === OWNER_FIELD);
  const open = allTasks.filter(task => !task.done);
  const selectedTask = params.get('task');

  return (
    <div className="lum-operations">
      <PageHead title="Operação luminus" sub="Clientes, entregas e tarefas da equipe no mesmo lugar.">
        <Link to="pm/projects" className="btn secondary">Todos os projetos</Link>
        <button type="button" className="btn" onClick={() => setCreating(true)}>Nova tarefa</button>
      </PageHead>
      {unavailable.length > 0 && <p role="status">Sem acesso às contas: {unavailable.join(', ')}. Elas não estão incluídas nas contagens.</p>}
      {data.error && <p role="alert" className="pm-error">{data.error} <button type="button" className="btn secondary small" onClick={() => void data.reload()}>Atualizar</button></p>}
      <div className="lum-summary" aria-label="Resumo da operação">
        <div><strong>{config.clients.length}</strong><span>clientes organizados</span></div>
        <div><strong>{open.length}</strong><span>tarefas em aberto</span></div>
        <div><strong>{open.filter(task => !ownerOf(task, people)).length}</strong><span>sem responsável</span></div>
        <div><strong>{open.filter(task => task.custom?.fila_luminus === 'A revisar').length}</strong><span>registros a revisar</span></div>
      </div>

      <section className="lum-section" aria-labelledby="lum-clients-title">
        <div className="lum-section-title"><h2 id="lum-clients-title">Por cliente</h2><button type="button" className="btn secondary small" onClick={() => setParams({ client: null, project: null })}>Ver todos</button></div>
        <div className="lum-client-grid">
          {config.clients.map(client => {
            const clientProjects = projects.filter(item => item.operations_location_id === client.location_id || item.id === client.project_id);
            const project = clientProjects[0];
            const selected = clientId === client.location_id || (!clientId && filter.project === client.project_id);
            return (
              <article className={`card lum-client${selected ? ' selected' : ''}`} key={client.location_id ?? client.project_id}>
                <button type="button" className="lum-card-title" aria-pressed={selected} onClick={() => setParams({ client: client.location_id ?? null, project: client.location_id ? null : client.project_id, task: null })}>{client.name}</button>
                <Badge tone={client.crm === 'external' ? 'blue' : 'gray'}>{crmLabel(client.crm)}</Badge>
                <p className="muted small">{client.notes}</p>
                <div className="lum-card-footer">
                  <span>{unavailable.includes(client.name) ? 'Sem acesso' : `${allTasks.filter(task => clientProjects.some(item => item.id === task.project_id) && !task.done).length} em aberto`}</span>
                  {client.location_id ? (
                    <button
                      type="button"
                      className="btn secondary small"
                      onClick={() => {
                        setLocation(client.location_id!);
                        window.location.href = '/app/pm';
                      }}
                    >
                      Abrir espaço ➔
                    </button>
                  ) : (
                    <Link to={`pm/${client.project_id}`}>Abrir quadro</Link>
                  )}
                </div>
                {!project && !client.location_id && <p role="status" className="pm-error">Projeto indisponível para este acesso.</p>}
              </article>
            );
          })}
        </div>
      </section>

      <section className="lum-section" aria-labelledby="lum-team-title">
        <div className="lum-section-title"><h2 id="lum-team-title">Por pessoa</h2><span className="muted small">{activeProject ? `Tarefas em ${activeProject.name}` : 'Todos os projetos'}</span></div>
        <div className="lum-team-grid">
          {people.map(person => <button type="button" className={`card lum-person${filter.person === person.name ? ' selected' : ''}`} key={person.name} aria-pressed={filter.person === person.name} onClick={() => setParams({ person: filter.person === person.name ? null : person.name })}><span>{person.name}</span><strong>{counts[person.name] ?? 0}</strong><small>em aberto</small></button>)}
        </div>
        <p className="muted small">As atribuições usam os usuários já cadastrados da equipe.</p>
      </section>

      <section className="lum-section" aria-labelledby="lum-tasks-title">
        <div className="lum-section-title"><h2 id="lum-tasks-title">{activeProject ? activeProject.name : 'Tarefas da operação'}{filter.person ? ` · ${filter.person === '__none' ? 'Sem responsável' : filter.person}` : ''}</h2><span className="muted">{filtered.length} tarefas</span></div>
        <div className="lum-filters">
          <Field label="Cliente ou projeto"><Select value={filter.project} onChange={value => setParams({ project: value, client: null })} options={[["", "Todos os projetos"], ...projects.map(project => [project.id, project.name] as [string, string])]} /></Field>
          <Field label="Responsável"><Select value={filter.person} onChange={value => setParams({ person: value })} options={[["", "Toda a equipe"], ["__none", "Sem responsável"], ...people.map(person => [person.name, person.name] as [string, string])]} /></Field>
          <Field label="Situação"><Select value={filter.state} onChange={value => setParams({ state: value })} options={[["open", "Em aberto"], ["done", "Concluídas"], ["all", "Todas"], ["review", "Histórico a revisar"]]} /></Field>
          <Field label="Fila"><Select value={filter.queue} onChange={value => setParams({ queue: value })} options={[["", "Todas as filas"], ...QUEUES.map(queue => [queue, queue] as [string, string])]} /></Field>
          <Field label="Buscar tarefa"><Input type="search" value={filter.query} onChange={value => setParams({ q: value })} placeholder="Título ou projeto" /></Field>
          <button type="button" className="btn secondary" onClick={() => setParams({ client: null, project: null, person: null, state: null, queue: null, q: null })}>Limpar filtros</button>
        </div>
        {error && <p role="alert" className="pm-error">{error}</p>}
        {filtered.length ? <div className="table-wrap"><table className="t lum-task-table"><thead><tr><th>Tarefa</th><th>Projeto</th><th>Responsável</th><th>Situação</th><th>Fila</th><th>Prazo</th></tr></thead><tbody>
          {filtered.map(item => {
            const task = item as OperationsTask;
            const project = projects.find(item => item.id === task.project_id);
            const disabled = busy.has(task.id);
            return <tr key={task.id}>
              <td><button type="button" className="lum-task-link" onClick={() => {
                if (task.operations_location_id !== currentLocation()) {
                  setLocation(task.operations_location_id);
                  window.location.href = `/app/pm/task/${task.id}`;
                } else setParams({ task: task.id });
              }}>{task.title}</button>{task.tags.includes('a-validar') && <small className="muted lum-task-note">Registro histórico — confirmar o que segue pendente</small>}</td>
              <td>{project?.name ?? 'Sem projeto'}</td>
              <td><select aria-label={`Responsável: ${task.title}`} value={ownerOf(task, people)} disabled={disabled || !canAssign} onChange={event => void update(task, ownerPatch(task, event.target.value, people))}><option value="">Sem responsável</option>{people.map(person => <option key={person.name} value={person.name}>{person.name}</option>)}</select></td>
              <td><select aria-label={`Situação: ${task.title}`} value={task.status_id ?? ''} disabled={disabled} onChange={event => void update(task, { status_id: event.target.value })}>{project?.statuses.map(status => <option key={status.id} value={status.id}>{formatStatusName(status.name)}</option>)}</select></td>
              <td><select aria-label={`Fila: ${task.title}`} value={task.custom?.fila_luminus ?? ''} disabled={disabled} onChange={event => void update(task, { custom: { fila_luminus: event.target.value } })}><option value="">Sem fila</option>{QUEUES.map(queue => <option key={queue} value={queue}>{queue}</option>)}</select></td>
              <td><input type="date" aria-label={`Prazo: ${task.title}`} value={task.due_at?.slice(0, 10) ?? ''} disabled={disabled} onChange={event => void update(task, { due_at: event.target.value || null })} /></td>
            </tr>;
          })}
        </tbody></table></div> : <Empty action={<button className="btn" onClick={() => setCreating(true)}>Criar tarefa</button>}>Nenhuma tarefa nesta seleção. Escolha outro filtro ou crie uma tarefa.</Empty>}
      </section>

      <section className="card lum-integrations" aria-labelledby="lum-integrations-title">
        <div><h2 id="lum-integrations-title">Integrações e leads{activeClient ? ` · ${activeClient.name}` : ''}</h2><p>{activeClient ? activeClient.notes : 'Os CRMs do Dr. Guilherme e da Ozare continuam sendo a origem dos dados comerciais. Podemos planejar conexões para acompanhar eventos e gerar tarefas aqui, sem duplicar suas bases.'}</p><p className="muted small">Nenhuma integração externa é ativada ao planejar uma tarefa. A configuração e os testes são feitos antes de colocar o fluxo em funcionamento.</p></div>
        <div className="lum-integration-actions"><button type="button" className="btn secondary" onClick={() => setConnecting(true)}>Planejar integração</button><Link to="settings/api" className="btn secondary">API e webhooks</Link><Link to="workflows" className="btn secondary">Automações</Link></div>
      </section>
      {creating && <NewOperationsTask data={data.data} project={filter.project || projects.find(project => project.operations_location_id === clientId)?.id || ''} person={filter.person === '__none' ? '' : filter.person} onClose={() => setCreating(false)} onCreated={async () => { setCreating(false); await data.reload(); }} />}
      {connecting && <IntegrationPlan data={data.data} project={filter.project || projects.find(project => project.operations_location_id === clientId)?.id || ''} onClose={() => setConnecting(false)} onCreated={async () => { setConnecting(false); await data.reload(); }} />}
      {selectedTask && <TaskModal key={selectedTask} id={selectedTask} onClose={() => setParams({ task: null })} onChanged={() => void data.reload()} openTask={id => setParams({ task: id })} />}
    </div>
  );
}

function NewOperationsTask({ data, project, person, onClose, onCreated }: { data: Data; project: string; person: string; onClose: () => void; onCreated: () => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState(project);
  const [owner, setOwner] = useState(person);
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!projectId || !title.trim()) { setError('Informe o projeto e o título da tarefa.'); return; }
    setBusy(true);
    try {
      const member = data.config.people.find(item => item.name === owner);
      const project = data.projects.find(item => item.id === projectId);
      if (!project) throw new Error('Selecione um projeto disponível.');
      await api.at(project.operations_location_id).post('/api/pm/tasks', { title: title.trim(), project_id: projectId, due_at: due || null, internal: true, assignees: member?.user_id ? [member.user_id] : [], custom: { [OWNER_FIELD]: owner, fila_luminus: 'Próximos' } });
      await onCreated();
    } catch (cause) { setError(serverText(cause instanceof Error ? cause.message : 'Não foi possível criar a tarefa.')); } finally { setBusy(false); }
  };
  return <Modal className="pm-task-modal" title="Nova tarefa" onClose={onClose}><form onSubmit={event => void submit(event)}>
    <Field label="O que precisa ser feito?"><Input value={title} onChange={setTitle} required autoFocus maxLength={300} /></Field>
    <Field label="Cliente ou projeto"><Select value={projectId} onChange={setProjectId} options={[["", "Selecione um projeto"], ...data.projects.map(item => [item.id, item.name] as [string, string])]} /></Field>
    <Field label="Responsável"><Select value={owner} onChange={setOwner} options={[["", "Definir depois"], ...data.config.people.map(item => [item.name, item.name] as [string, string])]} /></Field>
    <Field label="Prazo — opcional"><Input type="date" value={due} onChange={setDue} /></Field>
    {error && <p role="alert" className="pm-error">{error}</p>}
    <button type="submit" className="btn" disabled={busy}>{busy ? 'Criando…' : 'Criar tarefa'}</button>
  </form></Modal>;
}

function IntegrationPlan({ data, project, onClose, onCreated }: { data: Data; project: string; onClose: () => void; onCreated: () => Promise<void> }) {
  const [projectId, setProjectId] = useState(project || data.projects[0]?.id || '');
  const [flow, setFlow] = useState('Novo lead qualificado → tarefa de acompanhamento');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!projectId) { setError('Selecione um cliente.'); return; }
    setBusy(true);
    try {
      const target = data.projects.find(item => item.id === projectId);
      if (!target) throw new Error('Selecione um projeto disponível.');
      const client = data.config.clients.find(item => item.location_id === target.operations_location_id);
      await api.at(target.operations_location_id).post('/api/pm/tasks', { project_id: projectId, title: `Planejar integração: ${flow}`, description: `Cliente: ${client?.name ?? 'Operação interna'}\n\nFluxo desejado: ${flow}\n\nDefinir sistema de origem, evento, destino, campos, responsável e critérios de teste. Preservar o CRM atual. Validar duplicação de eventos antes de ativar. Esta tarefa não ativa conexão nem webhook.`, internal: true, tags: ['integracao-planejada'], custom: { fila_luminus: 'Próximos' } });
      await onCreated();
    } catch (cause) { setError(serverText(cause instanceof Error ? cause.message : 'Não foi possível criar o planejamento.')); } finally { setBusy(false); }
  };
  return <Modal title="Planejar integração" onClose={onClose}><form onSubmit={event => void submit(event)}><p>Cria uma tarefa de configuração para o cliente. A conexão só entra em funcionamento depois de configurada e testada.</p>
    <Field label="Cliente"><Select value={projectId} onChange={setProjectId} options={data.projects.map(item => [item.id, item.name])} /></Field>
    <Field label="Fluxo desejado"><Select value={flow} onChange={setFlow} options={['Novo lead qualificado → tarefa de acompanhamento', 'Mudança no CRM externo → atualizar acompanhamento', 'Tarefa concluída → avisar a equipe', 'Formulário → registrar lead e notificar responsável']} /></Field>
    {error && <p role="alert" className="pm-error">{error}</p>}<button className="btn" type="submit" disabled={busy}>{busy ? 'Criando…' : 'Criar tarefa de integração'}</button>
  </form></Modal>;
}
