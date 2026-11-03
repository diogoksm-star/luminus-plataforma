import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../web/src/i18n', () => ({ tr: () => (text: string) => text }));
vi.mock('../web/src/i18n/metadata', () => ({ localizeCatalogResponse: (_path: string, value: unknown) => value }));
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('keeps parallel client requests and writes in their source accounts without switching the selected account', async () => {
  const requests: { path: string; method: string; location: string }[] = [];
  vi.stubGlobal('localStorage', { getItem: () => 'central', setItem: vi.fn() });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
    requests.push({ path, method: options.method!, location: new Headers(options.headers).get('x-location-id')! });
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  }));
  const { api, currentLocation } = await import('../web/src/api');
  await Promise.all([api.at('arven').get('/api/pm/tasks'), api.at('bia').get('/api/pm/tasks'), api.get('/api/pm/tasks')]);
  await api.at('bia').patch('/api/pm/tasks/bia-task', { due_at: null });
  expect(requests.map(request => request.location)).toEqual(['arven', 'bia', 'central', 'bia']);
  expect(requests[3]).toMatchObject({ method: 'PATCH', path: '/api/pm/tasks/bia-task' });
  expect(currentLocation()).toBe('central');
});
