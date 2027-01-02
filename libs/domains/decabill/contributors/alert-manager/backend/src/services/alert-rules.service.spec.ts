import { ADMIN, ALICE, BOB, condition, DECLARED, later, NOW, ruleInput } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertRulesService', () => {
  it('keeps the switch of a predefined rule while the declaration changes', async () => {
    const { modules, overviewService, rulesService } = setup();
    const id = (await overviewService.overview('sub-item-a', 'item-a', ALICE)).rules[0]?.id ?? '';

    await expect(rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE)).resolves.toMatchObject({
      enabled: false,
      enabledOverride: true,
    });
    Object.assign(modules['alert-manager'] ?? {}, {
      alertRules: [{ ...DECLARED, name: { en: 'New name', de: 'Neu' } }],
    });
    expect((await overviewService.overview('sub-item-a', 'item-a', ALICE)).rules[0]).toMatchObject({
      id,
      name: 'New name',
      enabled: false,
    });
    await expect(rulesService.setEnabled('sub-item-a', 'item-a', id, true, ALICE)).resolves.toMatchObject({
      enabledOverride: false,
    });
  });

  it('creates, changes and deletes own rules', async () => {
    const { auditLog, rules, rulesService } = setup();
    const rule = await rulesService.create('sub-item-a', 'item-a', ruleInput(), ALICE);

    expect(rule).toMatchObject({ origin: 'own', unit: 'percent', channelIds: null, enabled: true });
    await rulesService.update('sub-item-a', 'item-a', rule.id, ruleInput({ name: 'Renamed' }), ADMIN);
    expect(rules.rows[0]).toMatchObject({ name: 'Renamed', userId: 'alice' });
    await expect(rulesService.remove('sub-item-b', 'item-b', rule.id, ALICE)).rejects.toMatchObject({ status: 404 });
    await expect(rulesService.remove('sub-item-a', 'item-a', rule.id, BOB)).rejects.toMatchObject({ status: 404 });
    await rulesService.remove('sub-item-a', 'item-a', rule.id, ALICE);
    expect(rules.rows).toHaveLength(0);
    expect(auditLog.log).toHaveBeenCalledTimes(3);
  });

  it('refuses notices, foreign channels and more rules than allowed', async () => {
    const { channelsService, rulesService } = setup();
    const [foreign] = await channelsService.list(BOB);
    const create = (over: object) => rulesService.create('sub-item-a', 'item-a', ruleInput(over), ALICE);

    await expect(create({ condition: { type: 'notice', code: 'example.down' } })).rejects.toMatchObject({
      status: 400,
    });
    await expect(create({ channelIds: [foreign?.id] })).rejects.toMatchObject({ status: 400 });

    process.env['BILLING_ALERTS_MAX_RULES'] = '1';

    try {
      await create({});
      await expect(create({})).rejects.toMatchObject({ status: 409 });
    } finally {
      delete process.env['BILLING_ALERTS_MAX_RULES'];
    }
  });

  it('ends the alert without a message when the rule is switched off', async () => {
    const { check, deliveries, incidents, rules, rulesService, setCpu } = setup();

    setCpu(95);
    await check();
    await rulesService.setEnabled('sub-item-a', 'item-a', rules.rows[0]?.id ?? '', false, ALICE);
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'rule_disabled' }]);
    expect(deliveries.rows).toHaveLength(1);
  });

  it('forgets failures only when the rule changes to another source', async () => {
    const { rules, rulesService } = setup();
    const chart = (sourceKey: string, chartKey: string) => ({
      condition: { ...condition, dataset: { kind: 'chart' as const, sourceKey, chartKey, seriesKey: 'x' } },
    });
    const { id } = await rulesService.create('sub-item-a', 'item-a', ruleInput(chart('hetzner', 'cpu')), ALICE);
    const row = () => rules.rows.find((rule) => rule.id === id);
    const failed = { sourceFailures: 3, sourceFailedAt: NOW, lastEvaluatedAt: later(-60) };

    rules.patch(id, failed);
    await rulesService.update('sub-item-a', 'item-a', id, ruleInput(chart('hetzner', 'disk')), ALICE);
    expect(row()).toMatchObject(failed);
    await rulesService.update('sub-item-a', 'item-a', id, ruleInput(chart('backup-manager', 'size')), ALICE);
    expect(row()).toMatchObject({ sourceFailures: 0, sourceFailedAt: null, lastEvaluatedAt: later(-60) });
  });

  it('ends the alert of a predefined rule whose add-on is gone', async () => {
    const { check, incidents, modules, rules, setCpu } = setup();

    setCpu(95);
    await check();
    Object.assign(modules['alert-manager'] ?? {}, { alertRules: [] });
    await check(later(1));
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'unavailable' }]);
    expect(rules.rows.find((row) => row.name === 'High CPU')).toMatchObject({ state: 'ok', lastValue: null });
  });
});
