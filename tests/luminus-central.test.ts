import { describe, expect, it } from 'vitest';
import { loadOperationsData, reconcilePeople } from '../web/src/pages/luminus-operations-data';
import { filterOperationsTasks } from '../web/src/pages/luminus-operations-model';
import { startTestApp } from './helpers';

describe('luminus consolidated view', () => {
  function fixture(access = ['central', 'client']) {
    const calls: string[] = [];
    const at = (location: string) => ({ get: async <T>(path: string): Promise<T> => {
      calls.push(`${location}:${path}`);
      if (!access.includes(location)) throw new Error('Forbidden');
      let result: unknown;
      if (path === '/api/location') result = { settings: { luminus_operations: { enabled: true, people: [{ name: 'Diogo', user_id: 'old-admin' }], clients: [{ name: 'Cliente', location_id: 'client', project_id: 'deleted-project' }] } } };
      else if (path === '/api/me') result = { locations: access.map(id => ({ id, name: id })) };
      else if (path === '/api/pm/team') result = [{ id: 'diogo', name: 'Diogo Kaleo' }];
      else if (path === '/api/pm/custom-fields') result = [];
      else if (path === '/api/pm/projects') result = [{ id: `${location}-project` }];
      else if (path.startsWith('/api/pm/projects/')) result = { id: `${location}-project`, name: location };
      else if (path.startsWith('/api/pm/tasks')) {
        const offset = Number(new URLSearchParams(path.split('?')[1]).get('offset'));
        result = { total: 2, tasks: [{ id: `${location}-${offset}`, project_id: `${location}-project`, title: location, done: false, custom: {}, assignees: [{ id: 'diogo' }] }] };
      } else throw new Error(path);
      return result as T;
    } });
    return { at, calls };
  }

  it('loads current projects and every task page, preserving source scope and user filtering', async () => {
    const { at } = fixture();
    const data = await loadOperationsData('central', at);
    expect(data.tasks).toHaveLength(4);
    expect(data.projects.map(p => p.id)).toEqual(['central-project', 'client-project']);
    expect(data.tasks.filter(t => t.operations_location_id === 'client')).toHaveLength(2);
    expect(data.config.people[0].user_id).toBe('diogo');
    expect(filterOperationsTasks(data.tasks, { project: 'client-project', person: 'Diogo', state: 'open', queue: '', query: '' }, data.config.people)).toHaveLength(2);
    expect(data.unavailable).toEqual([]);
  });

  it('never requests an inaccessible client and labels omitted accounts explicitly', async () => {
    const { at, calls } = fixture(['central']);
    const data = await loadOperationsData('central', at);
    expect(data.tasks).toHaveLength(2);
    expect(data.unavailable).toEqual(['Cliente']);
    expect(calls.some(call => call.startsWith('client:'))).toBe(false);
  });

  it('does not substitute a similarly named client for a team member', () => {
    const config = { enabled: true, clients: [], people: [{ name: 'Rafael', user_id: null }, { name: 'Guilherme', user_id: null }] };
    const team = [{ id: 'zaccari', name: 'Rafael Zaccari', email: '' }, { id: 'braga', name: 'Dr. Guilherme Braga', email: '' }];
    expect(reconcilePeople(config, team).people.every(person => person.user_id === null)).toBe(true);
  });

  it('works through the real APIs for a member without agency administration access', async () => {
    const t = await startTestApp();
    try {
      await t.setup();
      const central = t.api.location;
      const client = (await t.api.post('/api/locations', { name: 'Cliente' })).data.id;
      const localProject = (await t.api.post('/api/pm/projects', { name: 'Interno' })).data.id;
      const clientProject = (await t.api.post('/api/pm/projects', { name: 'Entrega' }, { 'x-location-id': client })).data.id;
      await t.api.post('/api/pm/tasks', { title: 'Interna', project_id: localProject, internal: true });
      await t.api.post('/api/pm/tasks', { title: 'Do cliente', project_id: clientProject, internal: true }, { 'x-location-id': client });
      await t.api.patch('/api/location', { settings: { luminus_operations: { enabled: true, people: [], clients: [{ name: 'Cliente', location_id: client, project_id: 'old' }] } } });
      await t.api.post('/api/users', { email: 'operator@example.test', name: 'Operador', password: 'test-only-password-123', role: 'member', locations: [central, client] });
      await t.api.post('/api/auth/login', { email: 'operator@example.test', password: 'test-only-password-123' });
      expect((await t.api.get('/api/locations')).status).toBe(403);
      const data = await loadOperationsData(central, location => ({ get: async <T>(path: string) => {
        const response = await t.api.get(path, { 'x-location-id': location });
        if (response.status !== 200) throw new Error(`${path}: ${response.status}`);
        return response.data as T;
      } }));
      expect(data.tasks.map(task => task.title).sort()).toEqual(['Do cliente', 'Interna']);
      expect(data.tasks.find(task => task.title === 'Do cliente')?.operations_location_id).toBe(client);
    } finally { await t.close(); }
  });
});
