import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupPm, type Pm } from './pm-helpers.js';

describe('mobile operations notification inbox', () => {
  let p: Pm;
  const deliveries: any[] = [];
  beforeAll(async () => {
    p = await setupPm();
    p.t.app.services.pushSinks = [async (notification: any) => { deliveries.push(notification); }];
  });
  afterAll(async () => { await p.t.close(); });

  it('receives leads across subaccounts, opens the correct account, and marks only the current user read', async () => {
    const { t, A, B, chef, anna } = p;
    const a = (await t.api.post('/api/contacts', { name: 'Lead A', phone: '+5511999990000' })).data;
    t.api.setLocation(B);
    const b = (await t.api.post('/api/contacts', { name: 'Lead B' })).data;
    t.api.setLocation(A);
    await t.app.events.flush();
    const inbox = (await t.api.get('/api/push/notifications')).data;
    expect(inbox.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'leads', location_id: A, link: `/app/contacts/${a.id}`, whatsapp_url: 'https://wa.me/5511999990000' }),
      expect.objectContaining({ kind: 'leads', location_id: B, link: `/app/contacts/${b.id}` }),
    ]));
    const lead = inbox.items.find((n: any) => n.link === `/app/contacts/${a.id}`);
    await t.api.post('/api/push/notifications/read', { ids: [lead.id] });
    expect(t.app.db.get('SELECT read_at FROM push_log WHERE user_id = ? AND tag = ?', chef, `lead-${a.id}`).read_at).toBeTruthy();
    expect(t.app.db.get('SELECT read_at FROM push_log WHERE user_id = ? AND tag = ?', anna.id, `lead-${a.id}`).read_at).toBeNull();
    const member = await p.login(anna.email);
    const limited = (await member('GET', '/api/push/notifications')).data;
    expect(limited.items.some((n: any) => n.location_id === B)).toBe(false);
    expect(deliveries.find((n) => n.tag === `lead-${b.id}`).userIds).not.toContain(anna.id);
  });

  it('does not notify recipients who opted out or lost subaccount access', async () => {
    const { t, A, B, anna } = p;
    const member = await p.login(anna.email);
    await member('PUT', '/api/push/prefs', { leads: false });
    const before = deliveries.length;
    await t.app.services.pushNotify({ locationId: A, userIds: [anna.id], kind: 'leads', title: 'Opted out' });
    await t.app.services.pushNotify({ locationId: B, userIds: [anna.id], kind: 'leads', title: 'No access' });
    expect(deliveries.slice(before).flatMap((n) => n.userIds)).not.toContain(anna.id);
    t.app.db.run('UPDATE users SET locations = ? WHERE id = ?', '[]', anna.id);
    expect((await member('GET', '/api/push/notifications')).data.items).toHaveLength(0);
    t.app.db.run('UPDATE users SET locations = ? WHERE id = ?', JSON.stringify([A]), anna.id);
  });

  it('notifies calendar users of bookings and project assignees only once', async () => {
    const { t, A, B, nora, ben } = p;
    const contact = (await t.api.post('/api/contacts', { name: 'Calendar contact' })).data;
    t.app.events.emit(A, 'appointment.booked', { contactId: contact.id, appointment: { id: 'test-booking', start_at: '2026-11-05T18:00:00Z' } });
    await t.app.events.flush();
    expect(deliveries.find((n) => n.tag === 'appt-test-booking').userIds).toContain(nora.id);
    const task = (await t.api.post('/api/pm/tasks', { title: 'PM mobile assignment', assignees: [ben.id] })).data;
    await t.app.events.flush();
    expect(deliveries.filter((n) => n.tag === `pm-${task.id}`)).toHaveLength(1);
    const member = await p.login(ben.email);
    const inbox = (await member('GET', '/api/push/notifications')).data;
    expect(inbox.items.filter((n: any) => n.task_id === task.id)).toHaveLength(1);
    expect(inbox.items.every((n: any) => n.location_id !== B)).toBe(true);
  });
});
