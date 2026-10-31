import { getLocale, legacyText } from './index';

const LABELS = new Set(['label', 'title', 'description', 'hint', 'help', 'text', 'message', 'category', 'kind']);
const BUILTIN_CATALOGS = new Set([
  '/api/workflows/meta', '/api/wiki/templates', '/api/forms/templates', '/api/reports/templates',
  '/api/role-templates', '/api/canvas/templates', '/api/site-templates',
  '/api/integrations/catalog', '/api/agency/integrations/catalog',
]);

/** A display copy of code-authored metadata. IDs, keys, values and user records never get traversed. */
function builtin(value: unknown): any {
  if (Array.isArray(value)) return value.map(builtin);
  if (value === null || typeof value !== 'object') return value;
  const fieldDescriptor = 'label' in value && ('type' in value || 'key' in value);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    typeof item === 'string' && (LABELS.has(key) || (key === 'name' && !fieldDescriptor))
      ? legacyText(item)
      : typeof item === 'object' ? builtin(item) : item,
  ]));
}

export function localizeCatalogResponse<T>(path: string, data: T): T {
  if (getLocale() !== 'pt' || !data || typeof data !== 'object') return data;
  const endpoint = path.split('?')[0];
  if (BUILTIN_CATALOGS.has(endpoint)) return builtin(data);
  if (endpoint === '/api/pm/meta') {
    const meta = data as Record<string, any>;
    return {
      ...meta,
      priorities: builtin(meta.priorities),
      categories: Object.fromEntries(Object.entries(meta.categories ?? {}).map(([key, label]) => [key, typeof label === 'string' ? legacyText(label) : label])),
      dependency_types: builtin(meta.dependency_types),
      automation: builtin(meta.automation),
    } as T;
  }
  if (endpoint === '/api/pm/templates') {
    const templates = data as Record<string, any>;
    return { ...templates, projects: templates.projects?.map((item: any) => item.builtin ? builtin(item) : item) } as T;
  }
  return data;
}
