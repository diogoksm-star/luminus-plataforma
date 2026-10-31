import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { filterOperationsTasks, OWNER_FIELD, ownerOf, ownerPatch, TEAM_NAMES } from '../web/src/pages/luminus-operations-model';
import type { Task } from '../web/src/pages/PmKit';
import { scanDisplayText } from '../scripts/luminus-localization';
import { startTestApp } from './helpers';

const people = TEAM_NAMES.map(name => ({ name, user_id: name === 'Diogo' ? 'diogo-login' : null }));
const task = (id: string, project: string, owner: string, done = false) => ({ id, title: id, project_id: project, project: { name: project }, done, custom: { [OWNER_FIELD]: owner, fila_luminus: 'Próximos' }, assignees: [] }) as unknown as Task;

describe('luminus task views', () => {
  const tasks = [task('Travel / tarefa', 'travel', 'Guilherme'), task('Bia / tarefa', 'bia', 'Guilherme'), task('Travel / entregue', 'travel', 'Diogo', true), task('Travel / sem dono', 'travel', '')];
  const base = { project: '', person: '', state: 'open', queue: '', query: '' };
  it('combines client and person without mixing tasks from another client', () => {
    expect(filterOperationsTasks(tasks, { ...base, project: 'travel', person: 'Guilherme' }, people).map(row => row.id)).toEqual(['Travel / tarefa']);
    expect(filterOperationsTasks(tasks, { ...base, person: 'Guilherme' }, people)).toHaveLength(2);
  });
  it('keeps unassigned, completed and historical review selections distinct', () => {
    expect(filterOperationsTasks(tasks, { ...base, person: '__none' }, people).map(row => row.id)).toEqual(['Travel / sem dono']);
    expect(filterOperationsTasks(tasks, { ...base, state: 'done' }, people).map(row => row.id)).toEqual(['Travel / entregue']);
    expect(filterOperationsTasks(tasks, { ...base, state: 'review' }, people)).toEqual([]);
  });
  it('preserves other custom fields by sending only the field being changed and never invents login IDs', () => {
    const patch = ownerPatch(tasks[0], 'Guilherme', people);
    expect(patch).toEqual({ custom: { [OWNER_FIELD]: 'Guilherme' }, assignees: [] });
    expect(ownerPatch(tasks[0], 'Diogo', people).assignees).toEqual(['diogo-login']);
    expect(() => ownerPatch(tasks[0], 'Outra pessoa', people)).toThrow();
    expect(ownerOf({ custom: {}, assignees: [{ id: 'diogo-login', name: 'Diogo', email: '' }] }, people)).toBe('Diogo');
  });
  it('keeps local business text out of the public-source translation inventory', () => {
    expect(scanDisplayText('// luminus-native-pt: local\nconst a = <h1>Texto privado da operação</h1>;', 'local.tsx').texts).toEqual([]);
  });
});

describe('operational assignments through the existing task API', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let projectId: string;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
    projectId = (await t.api.post('/api/pm/projects', { name: 'Cliente teste', owner_id: null })).data.id;
    await t.api.post('/api/pm/custom-fields', { key: OWNER_FIELD, label: 'Responsável da equipe', type: 'select', options: [...TEAM_NAMES] });
    await t.api.post('/api/pm/custom-fields', { key: 'fila_luminus', label: 'Fila', type: 'select', options: ['Próximos', 'Aguardando'] });
  });
  afterAll(() => t.close());
  it('creates, reassigns, changes queue and completes a real task without creating users', async () => {
    const users = (await t.api.get('/api/users')).data;
    const created = await t.api.post('/api/pm/tasks', { project_id: projectId, title: 'Conferir entrega', internal: true, custom: { [OWNER_FIELD]: 'Guilherme', fila_luminus: 'Próximos' } });
    expect(created.status).toBe(200);
    const id = created.data.id;
    expect((await t.api.get(`/api/pm/tasks?project_id=${projectId}`)).data.tasks[0].custom[OWNER_FIELD]).toBe('Guilherme');
    expect((await t.api.patch(`/api/pm/tasks/${id}`, { custom: { [OWNER_FIELD]: 'Bruno' } })).status).toBe(200);
    expect((await t.api.patch(`/api/pm/tasks/${id}`, { custom: { fila_luminus: 'Aguardando' } })).status).toBe(200);
    const read = (await t.api.get(`/api/pm/tasks/${id}`)).data.task;
    expect(read.custom).toMatchObject({ [OWNER_FIELD]: 'Bruno', fila_luminus: 'Aguardando' });
    expect((await t.api.get(`/api/pm/tasks?project_id=${projectId}`)).data.tasks[0].custom).toMatchObject({ [OWNER_FIELD]: 'Bruno', fila_luminus: 'Aguardando' });
    expect(read.assignees).toEqual([]);
    expect((await t.api.patch(`/api/pm/tasks/${id}`, { custom: { [OWNER_FIELD]: 'Pessoa inexistente' } })).status).toBe(400);
    const project = (await t.api.get(`/api/pm/projects/${projectId}`)).data;
    const done = project.statuses.find((status: any) => status.category === 'done');
    await t.api.patch(`/api/pm/tasks/${id}`, { status_id: done.id });
    expect((await t.api.get(`/api/pm/tasks/${id}`)).data.task.done).toBe(true);
    expect((await t.api.get('/api/users')).data).toHaveLength(users.length);
  });
});
