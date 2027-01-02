import type { AlertMetricCondition } from '@forepath/decabill/backend/util-contributor-host';

import { ADMIN, ALICE, BOB, condition, NOW, ruleInput } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertPresetsService', () => {
  const input = (rules: object[] = [ruleInput()]) => ({ name: 'Base', rules }) as never;

  it('reaches services without own switches at once and waits for the others', async () => {
    const { presetsService, rules, rulesService } = setup();
    const preset = await presetsService.create(input([ruleInput(), ruleInput({ name: 'Second' })]), ALICE);

    await presetsService.assign(preset.id, ['item-a', 'item-b'], ALICE);

    const ofItem = (itemId: string) => rules.rows.filter((row) => row.subscriptionItemId === itemId);

    expect(ofItem('item-a')).toHaveLength(2);
    await rulesService.setEnabled('sub-item-b', 'item-b', ofItem('item-b')[0]?.id ?? '', false, ALICE);

    const [first] = preset.rules;
    const updated = await presetsService.update(
      preset.id,
      input([ruleInput({ id: first?.id, condition: { ...condition, threshold: 70 } }), ruleInput({ name: 'Third' })]),
      ALICE,
    );

    expect(updated.services.map((service) => [service.itemId, service.updateAvailable, service.overrides])).toEqual([
      ['item-a', false, 0],
      ['item-b', true, 1],
    ]);
    expect(ofItem('item-a').map((row) => row.name)).toEqual(['CPU', 'Third']);
    expect(ofItem('item-a')[0]?.condition).toMatchObject({ threshold: 70 });
    expect(ofItem('item-b').map((row) => row.name)).toEqual(['CPU', 'Second']);

    await presetsService.confirmUpdate(preset.id, 'item-b', ALICE);
    expect(ofItem('item-b')).toMatchObject([
      { name: 'CPU', enabled: false, enabledOverride: true, condition: { threshold: 70 } },
      { name: 'Third', enabled: true },
    ]);
  });

  it('changes nothing on suspended services', async () => {
    const { items, presetsService, rules } = setup();
    const preset = await presetsService.create(input(), ALICE);

    await presetsService.assign(preset.id, ['item-a', 'item-b'], ALICE);
    (items.get('item-b') as { suspendedAt: Date | null }).suspendedAt = NOW;

    const changed = { id: preset.rules[0]?.id, condition: { ...condition, threshold: 70 } };
    const updated = await presetsService.update(preset.id, input([ruleInput(changed)]), ALICE);

    expect(rules.rows.map((row) => (row.condition as AlertMetricCondition).threshold)).toEqual([70, 90]);
    expect(updated.services.map((service) => service.updateAvailable)).toEqual([false, true]);
    await presetsService.remove(preset.id, ALICE, false);
    expect(rules.rows).toMatchObject([{ subscriptionItemId: 'item-b', origin: 'own', originKey: null }]);
  });

  it('keeps the rules as own ones when a preset is detached or deleted', async () => {
    const { assignments, presetsService, rules } = setup();
    const preset = await presetsService.create(input(), ALICE);

    await presetsService.assign(preset.id, ['item-a', 'item-b'], ALICE);
    await presetsService.detach(preset.id, 'item-a', ALICE, false);
    expect(rules.rows).toMatchObject([{ subscriptionItemId: 'item-b', origin: 'preset' }]);
    await presetsService.remove(preset.id, ALICE, true);
    expect(rules.rows).toMatchObject([{ origin: 'own', originKey: null }]);
    expect(assignments.rows).toHaveLength(0);
  });

  it('keeps presets and services of customers apart', async () => {
    const { presetsService, rules } = setup();
    const preset = await presetsService.create(input(), ALICE);

    await expect(presetsService.get(preset.id, BOB)).rejects.toMatchObject({ status: 404 });
    await expect(presetsService.assign(preset.id, ['item-x'], ALICE)).rejects.toMatchObject({ status: 404 });
    // An admin cannot put a customer's preset on the server of another one either.
    await expect(presetsService.assign(preset.id, ['item-a', 'item-x'], ADMIN)).rejects.toMatchObject({ status: 404 });
    expect(rules.rows).toHaveLength(0);
  });

  it('provides presets of admins to everyone, read-only', async () => {
    const { channelsService, presetsService } = setup();
    const [login] = await channelsService.list(ALICE);

    await expect(presetsService.create(input([ruleInput({ channelIds: [login?.id] })]), ADMIN)).rejects.toMatchObject({
      status: 400,
    });

    const preset = await presetsService.create(input(), ADMIN);

    await presetsService.assign(preset.id, ['item-a'], ALICE);
    await presetsService.assign(preset.id, ['item-x'], BOB);
    await expect(presetsService.update(preset.id, input(), ALICE)).rejects.toMatchObject({ status: 403 });
    await expect(presetsService.remove(preset.id, ALICE, true)).rejects.toMatchObject({ status: 403 });

    // Services of other customers stay hidden.
    const [seen] = await presetsService.list(ALICE);

    expect(seen).toMatchObject({ provided: true, editable: false });
    expect(seen?.services.map((service) => service.itemId)).toEqual(['item-a']);
    expect((await presetsService.list(ADMIN))[0]?.services).toHaveLength(2);
  });

  it('checks the room for rules on all services first', async () => {
    const { presetsService, rules, rulesService } = setup();
    const preset = await presetsService.create(input([ruleInput(), ruleInput()]), ALICE);

    process.env['BILLING_ALERTS_MAX_RULES'] = '2';

    try {
      await rulesService.create('sub-item-b', 'item-b', ruleInput(), ALICE);
      await expect(presetsService.assign(preset.id, ['item-a', 'item-b'], ALICE)).rejects.toMatchObject({
        status: 409,
      });
      expect(rules.rows).toHaveLength(1);
    } finally {
      delete process.env['BILLING_ALERTS_MAX_RULES'];
    }
  });
});
