import { ALICE, condition, DECLARED, later, NOW } from '../testing/alert-fixtures.testing';
import { eventsOf, setup } from '../testing/alert-services.testing';

describe('AlertEvaluatorService', () => {
  it('fires once, tells the default channel and resolves', async () => {
    const { check, deliveries, incidents, jobs, publisher, setCpu } = setup();

    setCpu(95);
    await check();
    await check(later(1));
    expect(incidents.rows).toMatchObject([
      { status: 'firing', value: 95, threshold: 90, serviceName: 'Server item-a' },
    ]);
    expect(deliveries.rows).toMatchObject([{ kind: 'triggered', status: 'queued' }]);
    expect(jobs.enqueue).toHaveBeenCalledTimes(1);
    expect(eventsOf(publisher, 'alert.triggered')).toHaveLength(1);

    setCpu(10, later(2));
    await check(later(2));
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'recovered' }]);
    expect(deliveries.rows.map((row) => row.kind)).toEqual(['triggered', 'resolved']);
    expect(eventsOf(publisher, 'alert.resolved')).toHaveLength(1);
  });

  it('shows the first value of a reset rule at once when nobody has to be asked', async () => {
    const { check, rules, rulesService, setCpu } = setup();

    setCpu(10);
    await check();

    const id = rules.rows[0]?.id ?? '';

    await rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE);
    await rulesService.setEnabled('sub-item-a', 'item-a', id, true, ALICE);
    await check(later(1));
    expect(rules.rows[0]).toMatchObject({ lastEvaluatedAt: later(1), lastValue: 10 });
  });

  it('does not charge own cloud accounts to the shared limit', async () => {
    const { evaluator, items, rules, setCpu } = setup();

    process.env['BILLING_ALERTS_PROVIDER_CALLS'] = '1';

    try {
      for (const id of ['item-a', 'item-b']) Object.assign(items.get(id) ?? {}, { customerCloudAccountId: 'account' });

      setCpu(10, NOW, { sourceType: 'provider', sourceKey: 'hetzner' });
      await evaluator.evaluateTenant(NOW);
      expect(
        rules.rows
          .filter((row) => row.lastValue === 10)
          .map((row) => row.subscriptionItemId)
          .sort(),
      ).toEqual(['item-a', 'item-b', 'item-x']);
    } finally {
      delete process.env['BILLING_ALERTS_PROVIDER_CALLS'];
    }
  });

  it('leaves suspended services out and continues after a failure', async () => {
    const { evaluator, incidents, items, readCharts, setCpu } = setup();

    (items.get('item-b') as { suspendedAt: Date | null }).suspendedAt = NOW;
    setCpu(95);
    readCharts.mockRejectedValueOnce(new Error('broken'));
    await evaluator.evaluateTenant(NOW);
    expect(incidents.rows.map((row) => row.subscriptionItemId)).toEqual(['item-x']);
  });

  it('sends what the add-on says about its notice', async () => {
    const { delivery, evaluator, jobs } = setup();
    const message = { en: 'The swarm shop cannot be managed.', de: 'Der Swarm shop kann nicht verwaltet werden.' };
    const deliver = jest.spyOn(delivery, 'queueIncident');

    await evaluator.followNotice(
      {
        state: 'raised',
        moduleKey: 'example',
        code: 'example.down',
        subscriptionId: 'sub-item-a',
        itemId: 'item-a',
        message,
      },
      NOW,
    );
    expect(deliver).toHaveBeenCalledWith(expect.anything(), 'triggered', null, message);
    expect(jobs.enqueue.mock.calls[0]?.[1]).toMatchObject({ message });
  });

  it('waits for the duration over several checks and ends at the recovery value', async () => {
    const { check, incidents, modules, rules, setCpu } = setup();
    const state = async (value: number, minute: number) => {
      setCpu(value, later(minute));
      await check(later(minute));

      return rules.rows[0]?.state;
    };

    Object.assign(modules['alert-manager'] ?? {}, {
      alertRules: [{ ...DECLARED, condition: { ...condition, recoveryThreshold: 80, forMinutes: 2 } }],
    });
    expect(await state(95, 0)).toBe('pending');
    expect(await state(95, 1)).toBe('pending');
    expect(incidents.rows).toHaveLength(0);
    expect(await state(95, 2)).toBe('firing');
    expect(await state(85, 3)).toBe('firing');
    expect(await state(80, 4)).toBe('ok');
    expect(incidents.rows).toMatchObject([
      { status: 'resolved', startedAt: later(2), resolvedAt: later(4), endReason: 'recovered' },
    ]);
  });

  it('writes an unchanged value only every few minutes', async () => {
    const { check, rules, setCpu } = setup();

    setCpu(10);
    await check();
    setCpu(11, later(4));
    await check(later(4));
    expect(rules.rows[0]).toMatchObject({ lastValue: 10, lastEvaluatedAt: NOW });
    await check(later(5));
    expect(rules.rows[0]).toMatchObject({ lastValue: 11, lastEvaluatedAt: later(5) });
  });

  it('starts nothing when somebody changed the rule meanwhile', async () => {
    const { check, incidents, rules, rulesRepository, setCpu } = setup();

    setCpu(95);
    rulesRepository.transition = async () => false;
    await check();
    expect(incidents.rows).toHaveLength(0);
    expect(rules.rows[0]?.state).toBe('ok');
  });

  it('ignores its own notices and those of suspended services', async () => {
    const { evaluator, incidents, items } = setup();
    const notice = { state: 'raised', code: 'example.down', subscriptionId: 'sub-item-a', itemId: 'item-a' } as const;

    await evaluator.followNotice({ ...notice, moduleKey: 'alert-manager' }, NOW);
    Object.assign(items.get('item-a') ?? {}, { suspendedAt: NOW });
    await evaluator.followNotice({ ...notice, moduleKey: 'example' }, NOW);
    expect(incidents.rows).toHaveLength(0);
  });

  it('follows notices of other add-ons', async () => {
    const { evaluator, incidents, publisher, signal } = setup();

    evaluator.onModuleInit();
    await signal('raised');
    await signal('raised');
    await signal('raised', 'example.other');
    expect(incidents.rows).toMatchObject([{ status: 'firing', ruleName: 'Down', value: null }]);
    expect(eventsOf(publisher, 'alert.triggered')[0]?.[1]).toMatchObject({ noticeCode: 'example.down' });
    await signal('resolved');
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'recovered' }]);
  });
});
