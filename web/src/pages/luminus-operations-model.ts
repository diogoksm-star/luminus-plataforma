// luminus-native-pt: local business interface; never send to upstream translation services.
import type { Task } from './PmKit';

export const OWNER_FIELD = 'responsavel_operacional';
export const TEAM_NAMES = ['Diogo', 'Guilherme', 'Rafael', 'Jô', 'Bruno'] as const;
export interface OperationsPerson { name: string; user_id?: string | null }
export interface OperationsClient {
  name: string;
  project_id: string;
  company_id: string;
  crm: 'external' | 'evaluate' | 'product';
  notes: string;
  location_id?: string;
}
export interface OperationsConfig {
  enabled: boolean;
  people: OperationsPerson[];
  clients: OperationsClient[];
}
export interface OperationsFilter { project: string; person: string; state: string; queue: string; query: string }

export function ownerOf(task: Pick<Task, 'custom' | 'assignees'>, people: OperationsPerson[]): string {
  const name = task.custom?.[OWNER_FIELD];
  if (typeof name === 'string' && name) return name;
  const match = people.find(person => person.user_id && task.assignees.some(assignee => assignee.id === person.user_id));
  return match?.name ?? '';
}

export function filterOperationsTasks(tasks: Task[], filter: OperationsFilter, people: OperationsPerson[]): Task[] {
  const query = filter.query.trim().toLocaleLowerCase('pt-BR');
  return tasks.filter(task => {
    if (filter.project && task.project_id !== filter.project) return false;
    const owner = ownerOf(task, people);
    if (filter.person === '__none' ? !!owner : filter.person && owner !== filter.person) return false;
    if (filter.state === 'open' && task.done) return false;
    if (filter.state === 'done' && !task.done) return false;
    if (filter.state === 'review' && (task.done || task.custom?.fila_luminus !== 'A revisar')) return false;
    if (filter.queue && task.custom?.fila_luminus !== filter.queue) return false;
    return !query || `${task.title} ${task.project?.name ?? ''}`.toLocaleLowerCase('pt-BR').includes(query);
  });
}

export function ownerPatch(task: Task, name: string, people: OperationsPerson[]) {
  const person = people.find(item => item.name === name);
  if (name && !person) throw new Error('Selecione uma pessoa da equipe.');
  return { custom: { [OWNER_FIELD]: name }, assignees: person?.user_id ? [person.user_id] : [] };
}

export const crmLabel = (mode: OperationsClient['crm']) => mode === 'external' ? 'CRM externo' : mode === 'product' ? 'Produto e compradores' : 'Captação a avaliar';
