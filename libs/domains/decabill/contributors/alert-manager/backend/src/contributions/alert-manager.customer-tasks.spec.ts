import { later, NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

import { AlertManagerCustomerTasks } from './alert-manager.customer-tasks';

describe('AlertManagerCustomerTasks', () => {
  it('reports running alerts of the given services as tasks of the customer', async () => {
    const { check, incidents, incidentsRepository, rules, rulesRepository, setCpu } = setup();
    const contribution = new AlertManagerCustomerTasks(incidentsRepository as never, rulesRepository as never);
    const service = (itemId: string) => ({ itemId, subscriptionId: `sub-${itemId}`, name: itemId });
    const tasks = async (userId: string, itemIds: string[], limit = 10) =>
      await contribution.getCustomerTasks({
        tenantId: 'default',
        userId,
        now: NOW,
        limit,
        services: itemIds.map(service),
      });

    setCpu(95);
    await check();

    const [incident] = incidents.list((row) => row.subscriptionItemId === 'item-a');

    if (!incident) throw new Error('No alert');

    await expect(tasks('alice', ['item-a'])).resolves.toEqual([
      expect.objectContaining({
        type: 'alert-manager.firing',
        itemId: incident.id,
        serviceItemId: 'item-a',
        severity: 'warning',
        scope: 'alerts:read',
        params: expect.objectContaining({ ruleName: 'High CPU', ruleNameDe: 'Hohe CPU' }),
      }),
    ]);
    // Neither other customers nor services that were not asked for.
    await expect(tasks('bob', ['item-a'])).resolves.toEqual([]);
    await expect(tasks('alice', ['item-b'])).resolves.toEqual(
      incidents.list((row) => row.subscriptionItemId === 'item-b').map(() => expect.anything()),
    );

    incidents.add({ ...incident, id: 'critical', severity: 'danger' });
    expect((await tasks('alice', ['item-a'])).map((task) => task.itemId)).toEqual(['critical', incident.id]);
    await expect(tasks('alice', ['item-a'], 1)).resolves.toHaveLength(1);

    rules.patch(incident.ruleId ?? '', { mutedUntil: later(60) });
    await expect(tasks('alice', ['item-a'])).resolves.toEqual([]);
    rules.patch(incident.ruleId ?? '', { mutedUntil: null, condition: { type: 'notice', code: 'antivirus.x' } });
    await expect(tasks('alice', ['item-a'])).resolves.toEqual([]);
  });
});
