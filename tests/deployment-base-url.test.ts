import { describe, expect, it } from 'vitest';
import { deploymentBaseUrl } from '../server/config';
import { startTestApp } from './helpers';

describe('deployment public URL', () => {
  const render = { RENDER: 'true', RENDER_EXTERNAL_URL: 'https://luminus-x8mf.onrender.com' };
  it('replaces a stale Render hostname with the platform-provided URL', () => {
    expect(deploymentBaseUrl({ ...render, PGHL_BASE_URL: 'https://luminus-app.onrender.com' }, 4700)).toBe(render.RENDER_EXTERNAL_URL);
  });
  it('uses Render metadata for missing or local configuration', () => {
    expect(deploymentBaseUrl(render, 4700)).toBe(render.RENDER_EXTERNAL_URL);
    expect(deploymentBaseUrl({ ...render, PGHL_BASE_URL: 'http://localhost:4700' }, 4700)).toBe(render.RENDER_EXTERNAL_URL);
  });
  it('preserves intentional custom domains and local installations', () => {
    expect(deploymentBaseUrl({ ...render, PGHL_BASE_URL: 'https://crm.example.com/' }, 4700)).toBe('https://crm.example.com');
    expect(deploymentBaseUrl({ PGHL_BASE_URL: 'https://other.onrender.com', RENDER_EXTERNAL_URL: render.RENDER_EXTERNAL_URL }, 4700)).toBe('https://other.onrender.com');
    expect(deploymentBaseUrl({}, 4700)).toBe('http://localhost:4700');
  });
  it('does not trust invalid deployment metadata or arbitrary hosts', () => {
    for (const native of ['invalid', 'http://luminus.onrender.com', 'https://unrelated.example.com', 'https://user:password@luminus.onrender.com']) {
      expect(deploymentBaseUrl({ ...render, RENDER_EXTERNAL_URL: native, PGHL_BASE_URL: 'https://existing.onrender.com' }, 4700)).toBe('https://existing.onrender.com');
    }
  });
  it('advertises the same correct Meta callback and webhook through the real agency endpoint', async () => {
    const t = await startTestApp({ baseUrl: deploymentBaseUrl({ ...render, PGHL_BASE_URL: 'https://luminus-app.onrender.com' }, 4700) });
    try {
      await t.setup();
      const { data } = await t.api.get('/api/ads/agency');
      expect(data.meta.redirect_uris).toEqual([`${render.RENDER_EXTERNAL_URL}/oauth/ads/meta/callback`]);
      expect(data.meta.webhook_url).toBe(`${render.RENDER_EXTERNAL_URL}/hooks/ads/meta`);
    } finally { await t.close(); }
  });
});
