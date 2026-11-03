import { expect, it } from 'vitest';
import { startTestApp } from './helpers';

it('persists a Business Login configuration and requests a session-bound code without conflicting scopes', async () => {
  const t = await startTestApp();
  try {
    await t.setup();
    const secret = 'fake-app-secret-for-tests-only';
    expect((await t.api.put('/api/ads/agency', { meta: { app_id: '123456789012345', app_secret: secret, config_id: '987654321098765' } })).status).toBe(200);
    const saved = await t.api.get('/api/ads/agency');
    expect(saved.data.meta).toMatchObject({ config_id: '987654321098765', secret_set: true });
    expect(JSON.stringify(saved.data)).not.toContain(secret);
    expect((await t.api.get('/api/ads/connections')).data.meta.agency.business_login).toBe(true);
    expect((await t.api.put('/api/ads/agency', { meta: { config_id: 'not-an-id' } })).status).toBe(400);
    const start = await t.api.post('/api/ads/connect/meta/start', { lead_ads: false });
    expect(start.status).toBe(200);
    const url = new URL(start.data.url);
    expect(url.searchParams.get('config_id')).toBe('987654321098765');
    expect(url.searchParams.get('client_id')).toBe('123456789012345');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('override_default_response_type')).toBe('true');
    expect(url.searchParams.has('scope')).toBe(false);
    expect(url.searchParams.get('state')).toBeTruthy();
    expect(start.data.url).not.toContain(secret);
    await t.api.put('/api/ads/agency', { meta: { config_id: '' } });
    expect((await t.api.get('/api/ads/connections')).data.meta.agency.business_login).toBe(false);
    const fallback = new URL((await t.api.post('/api/ads/connect/meta/start', {})).data.url);
    expect(fallback.searchParams.has('config_id')).toBe(false);
    expect(fallback.searchParams.get('scope')).toContain('ads_read');

    const priv = await t.api.raw('/privacy');
    expect(priv.status).toBe(200);
    expect(await priv.text()).toContain('Política de Privacidade — Luminus');

    const del = await t.api.raw('/privacy/deletion');
    expect(del.status).toBe(200);
    expect(await del.text()).toContain('Instruções de Exclusão de Dados do Usuário');
  } finally { await t.close(); }
});
