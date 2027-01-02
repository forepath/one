import { ADMIN, ALICE, later, NOW, ruleInput } from '../testing/alert-fixtures.testing';
import { eventsOf, setup } from '../testing/alert-services.testing';

describe('AlertIncidentsService', () => {
  it('mutes messages, and announces an alert that is still active afterwards', async () => {
    const { check, deliveries, incidents, overviewService, publisher, rulesService, setCpu } = setup();
    const id = (await overviewService.overview('sub-item-a', 'item-a', ALICE)).rules[0]?.id ?? '';

    await rulesService.mute('sub-item-a', 'item-a', id, 60, ALICE, NOW);
    setCpu(95);
    await check();
    expect(incidents.rows).toHaveLength(1);
    expect(deliveries.rows).toHaveLength(0);
    expect(eventsOf(publisher, 'alert.triggered')).toHaveLength(0);

    setCpu(95, later(61));
    await check(later(61));
    expect(deliveries.rows).toHaveLength(1);
  });

  it('reminds while the alert stays active', async () => {
    const { check, deliveries, rulesService, setCpu } = setup();
    const reminders = () => deliveries.rows.filter((row) => row.kind === 'reminder').length;

    await rulesService.create('sub-item-a', 'item-a', ruleInput({ reminderMinutes: 30 }), ALICE);
    setCpu(95);
    await check();
    setCpu(95, later(29));
    await check(later(29));
    expect(reminders()).toBe(0);
    await check(later(30));
    expect(reminders()).toBe(1);
  });

  it('sends nothing for a rule without channels', async () => {
    const { check, deliveries, incidents, overviewService, rulesService, setCpu } = setup();
    const id = (await overviewService.overview('sub-item-a', 'item-a', ALICE)).rules[0]?.id ?? '';

    await rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE);
    await rulesService.create('sub-item-a', 'item-a', ruleInput({ channelIds: [] }), ALICE);
    setCpu(95);
    await check();
    expect(incidents.rows).toHaveLength(1);
    expect(deliveries.rows).toHaveLength(0);
  });

  it('starts the alert that an interrupted check left out', async () => {
    const { check, incidents, rules, setCpu } = setup();

    setCpu(95);
    await check();
    rules.patch(rules.rows[0]?.id ?? '', { incidentId: null });
    await check(later(1));
    expect(incidents.rows).toHaveLength(2);
  });

  it('shows customers only their own alerts with the messages', async () => {
    const { check, incidentsService, setCpu } = setup();

    setCpu(95);
    await check();
    await check(NOW, 'item-x');

    const own = await incidentsService.list(ALICE, { userId: 'bob' });

    expect(own.items).toMatchObject([{ userId: 'alice', messages: [{ kind: 'triggered', status: 'queued' }] }]);
    expect((await incidentsService.list(ADMIN, {})).total).toBe(2);
  });
});
