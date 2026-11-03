// luminus-native-pt: central view; preserve each record's source account.
import type { Person, ProjectDetail, Task } from './PmKit';
import type { OperationsConfig } from './luminus-operations-model';

export type OperationsTask = Task & { operations_location_id: string };
export type OperationsProject = ProjectDetail & { operations_location_id: string };
export interface OperationsData {
  config: OperationsConfig;
  projects: OperationsProject[];
  tasks: OperationsTask[];
  fields: { key: string }[];
  unavailable: string[];
}
interface Reader { get<T>(path: string): Promise<T> }
const NAMES: Record<string, string> = { Diogo: 'Diogo Kaleo', Guilherme: 'Guilherme Aroxo', Rafael: 'Rafael Yorik', 'Jô': 'Joseanna', Bruno: 'Bruno Fabrício' };

export function reconcilePeople(config: OperationsConfig, team: Person[]): OperationsConfig {
  return { ...config, people: config.people.map(person => {
    const matches = team.filter(user => user.name === (NAMES[person.name] ?? person.name));
    // An unambiguous existing account only; never match clients by first name.
    const existing = team.find(user => user.id === person.user_id);
    return { ...person, user_id: matches.length === 1 ? matches[0].id : existing?.id ?? null };
  }) };
}

export async function loadOperationsData(current: string, at: (id: string) => Reader): Promise<OperationsData> {
  const local = at(current);
  const [location, me] = await Promise.all([
    local.get<{ settings: { luminus_operations?: OperationsConfig } }>('/api/location'),
    local.get<{ locations: { id: string; name: string }[] }>('/api/me'),
  ]);
  const accessible = me.locations;
  const config = location.settings?.luminus_operations ?? { enabled: false, people: [], clients: [] };
  // Only the configured central aggregates linked accounts, and only accounts returned for this user.
  const linked = new Set([current, ...(config.enabled ? config.clients.map(client => client.location_id).filter(Boolean) : [])]);
  const accounts = accessible.filter(account => linked.has(account.id));
  if (!accounts.some(account => account.id === current)) throw new Error('Conta atual indisponível para este acesso.');
  const unavailable = config.clients.filter(client => client.location_id && !accessible.some(account => account.id === client.location_id)).map(client => client.name);
  const results = await Promise.all(accounts.map(async account => {
    const scoped = at(account.id);
    const [projects, fields, team] = await Promise.all([
      scoped.get<ProjectDetail[]>('/api/pm/projects'), scoped.get<{ key: string }[]>('/api/pm/custom-fields'), scoped.get<Person[]>('/api/pm/team'),
    ]);
    const details = await Promise.all(projects.map(async project => ({ ...await scoped.get<ProjectDetail>(`/api/pm/projects/${project.id}`), operations_location_id: account.id })));
    const tasks: OperationsTask[] = [];
    for (;;) {
      const page = await scoped.get<{ tasks: Task[]; total: number }>(`/api/pm/tasks?limit=200&offset=${tasks.length}`);
      tasks.push(...page.tasks.map(task => ({ ...task, operations_location_id: account.id })));
      if (tasks.length >= page.total) break;
      if (!page.tasks.length) throw new Error('Não foi possível carregar todas as tarefas. Atualize a página.');
    }
    return { projects: details, tasks, fields, team };
  }));
  return {
    config: reconcilePeople(config, results.flatMap(result => result.team).filter((user, index, all) => all.findIndex(other => other.id === user.id) === index)),
    projects: results.flatMap(result => result.projects), tasks: results.flatMap(result => result.tasks),
    fields: results.flatMap(result => result.fields), unavailable,
  };
}
