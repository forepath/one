import { setup } from '../testing/alert-services.testing';

describe('AlertManagerAddon', () => {
  it('creates the default channel at the start and ends running alerts at the end', async () => {
    const { addon, channels, check, incidents, rules, setCpu } = setup();

    await addon.provision({ subscriptionId: 'sub-item-a', subscriptionItemId: 'item-a' } as never);
    expect(channels.rows).toHaveLength(1);
    setCpu(95);
    await check();
    await addon.teardown({ subscriptionItemId: 'item-a' } as never);
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'service_ended' }]);
    expect(rules.rows.length).toBeGreaterThan(0);
  });
});
