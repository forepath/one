import type { AlertMetricCondition } from '@forepath/decabill/backend/util-contributor-host';

import { ALICE, condition, later, NOW, ruleInput } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertReadingsService', () => {
  it('asks the provider only when nothing stored has values, when due and within the budget', async () => {
    const { check, incidents, readCharts, rules, setCpu } = setup();
    const providerCalls = () => readCharts.mock.calls.filter(([, , wants]) => wants?.('provider', 'hetzner')).length;

    setCpu(95);
    await check();
    expect(providerCalls()).toBe(0);

    setCpu(10, later(2), { sourceType: 'provider', sourceKey: 'hetzner' });
    // Checked two minutes ago: not due, so the state stays.
    await check(later(2));
    expect(providerCalls()).toBe(0);
    expect(rules.rows[0]?.state).toBe('firing');
    // Due, but no request left.
    await check(later(6), 'item-a', () => false);
    expect(providerCalls()).toBe(0);
    await check(later(6));
    expect(providerCalls()).toBe(1);
    expect(incidents.rows[0]?.status).toBe('resolved');
  });

  it('does not mistake a source that fails for missing data', async () => {
    const { check, incidents, rulesService, setCpu } = setup();

    await rulesService.create(
      'sub-item-a',
      'item-a',
      ruleInput({ condition: { ...condition, noData: 'alert' } }),
      ALICE,
    );
    setCpu(0, NOW, { sourceType: 'provider', sourceKey: 'hetzner', status: 'unavailable', charts: [] });
    await check();
    expect(incidents.rows).toHaveLength(0);
    setCpu(0, NOW, { sourceType: 'provider', sourceKey: 'hetzner', charts: [] });
    await check(later(10));
    expect(incidents.rows).toMatchObject([{ value: null }]);
  });

  it('asks a source that does not answer less and less often', async () => {
    const { check, readCharts, rules, setCpu } = setup();
    const providerCalls = () => readCharts.mock.calls.filter(([, , wants]) => wants?.('provider', 'hetzner')).length;

    setCpu(0, NOW, { sourceType: 'provider', sourceKey: 'hetzner', status: 'unavailable', charts: [] });

    const callsAt: number[] = [];

    for (let minute = 0; minute <= 40; minute += 1) {
      const before = providerCalls();

      await check(later(minute));

      if (providerCalls() > before) callsAt.push(minute);
    }

    expect(callsAt).toEqual([0, 5, 15, 35]);
    expect(rules.rows[0]).toMatchObject({ sourceFailures: 4 });
    setCpu(10, later(80), { sourceType: 'provider', sourceKey: 'hetzner' });
    await check(later(80));
    expect(rules.rows[0]).toMatchObject({ sourceFailures: 0, sourceFailedAt: null, lastValue: 10 });
  });

  it('keeps the distance when the rule is switched off and on', async () => {
    const { check, readCharts, rules, rulesService, setCpu } = setup();
    const providerCalls = () => readCharts.mock.calls.filter(([, , wants]) => wants?.('provider', 'hetzner')).length;

    setCpu(0, NOW, { sourceType: 'provider', sourceKey: 'hetzner', status: 'unavailable', charts: [] });
    await check();

    const id = rules.rows[0]?.id ?? '';

    await rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE);
    await rulesService.setEnabled('sub-item-a', 'item-a', id, true, ALICE);
    await check(later(1));
    expect(providerCalls()).toBe(1);
    expect(rules.rows[0]).toMatchObject({ sourceFailures: 1, sourceFailedAt: NOW });
  });

  it('neither moves up nor asks earlier when a rule that works is switched off and on', async () => {
    const { check, readCharts, rules, rulesService, setCpu } = setup();
    const providerCalls = () => readCharts.mock.calls.filter(([, , wants]) => wants?.('provider', 'hetzner')).length;

    setCpu(10, NOW, { sourceType: 'provider', sourceKey: 'hetzner' });
    await check();

    const id = rules.rows[0]?.id ?? '';

    for (let minute = 1; minute < 4; minute += 1) {
      await rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE);
      await rulesService.setEnabled('sub-item-a', 'item-a', id, true, ALICE);
      expect(rules.rows[0]).toMatchObject({ lastEvaluatedAt: NOW, lastValue: null });
      await check(later(minute));
    }

    expect(providerCalls()).toBe(1);
    await check(later(5));
    expect(providerCalls()).toBe(2);
    expect(rules.rows[0]).toMatchObject({ lastEvaluatedAt: later(5), lastValue: 10 });
  });

  it('sends one provider request per service and check, for each period in turn', async () => {
    const { check, readCharts, rules, rulesService, setCpu } = setup();
    const take = jest.fn(() => true);

    for (const windowMinutes of [120, 3 * 1440]) {
      const dto = ruleInput({ name: `Window ${windowMinutes}`, condition: { ...condition, windowMinutes } });

      await rulesService.create('sub-item-a', 'item-a', dto, ALICE);
    }

    setCpu(0, NOW, { sourceType: 'provider', sourceKey: 'hetzner', status: 'unavailable', charts: [] });

    const asked: Array<string | undefined> = [];

    for (let minute = 0; minute < 8; minute += 1) {
      readCharts.mockClear();
      await check(later(minute), 'item-a', take);

      const ranges = readCharts.mock.calls
        .filter(([, , wants]) => wants?.('provider', 'hetzner'))
        .map((call) => call[1]);

      expect(ranges.length).toBeLessThanOrEqual(1);
      asked.push(ranges[0]);
    }

    // A period that fails goes to the end, so the others get their turn.
    expect(new Set(asked.slice(0, 3))).toEqual(new Set(['1h', '24h', '7d']));
    expect(asked.slice(3, 5)).toEqual([undefined, undefined]);
    expect(asked.slice(5, 8)).toEqual(asked.slice(0, 3));
    expect(take).toHaveBeenCalledTimes(6);

    const metric = rules.rows.filter((row) => row.subscriptionItemId === 'item-a' && row.condition.type === 'metric');

    expect(metric.map((row) => row.sourceFailures)).toEqual([2, 2, 2]);
  });

  it('counts a dataset of an add-on that fails as no answer', async () => {
    const { check, incidents, modules, rules, rulesService } = setup();
    const dataset = { kind: 'module', moduleKey: 'example', datasetKey: 'web:memory' };

    Object.assign(modules['example'] ?? {}, {
      alertDatasets: {
        list: async () => {
          throw new Error('broken');
        },
      },
    });
    const { id } = await rulesService.create(
      'sub-item-a',
      'item-a',
      ruleInput({ condition: { ...condition, dataset, noData: 'alert' } }),
      ALICE,
    );

    await check();
    expect(rules.rows.find((row) => row.id === id)).toMatchObject({ state: 'ok', sourceFailures: 1 });
    expect(incidents.rows).toHaveLength(0);
  });

  it('offers and reads signals, charts, module datasets and usage meters', async () => {
    const { access, datasets, meters, modules, readings, setCpu } = setup();

    setCpu(42);
    Object.assign(modules['example'] ?? {}, {
      alertDatasets: {
        list: async () => [{ key: 'web:memory', label: 'Memory', group: 'web', unit: 'bytes' }],
        read: async () => [[NOW.getTime(), 5]],
      },
    });
    meters.push({ key: 'traffic', name: 'Traffic', unitLabel: 'GB', aggregatedValue: 80, effectiveIncludedUsage: 100 });

    const context = (await access.find('sub-item-a', 'item-a')) as never;
    const catalog = await datasets.catalog(context, NOW);

    expect(catalog.map((entry) => [entry.ref.kind, entry.group, entry.unit, entry.current])).toEqual([
      ['signal', null, 'percent', 42],
      ['chart', 'Node agent', 'percent', 42],
      ['module', 'Example: web', 'bytes', null],
      ['meter', null, 'GB', 80],
      ['meter', null, 'percent', 80],
    ]);

    const query = (id: string, dataset: object, remoteDue = true) => ({
      id,
      condition: { ...condition, dataset } as AlertMetricCondition,
      remoteDue,
    });
    const values = await readings.read(
      context,
      [
        query('module', { kind: 'module', moduleKey: 'example', datasetKey: 'web:memory' }),
        query('gone', { kind: 'module', moduleKey: 'removed', datasetKey: 'x' }),
        query('meter', { kind: 'meter', meterKey: 'traffic', measure: 'included_percent' }),
        query('chart', { kind: 'chart', sourceKey: 'node-agent', chartKey: 'cpu', seriesKey: 'usage' }),
      ],
      NOW,
    );

    expect(Object.fromEntries(values)).toEqual({
      module: { value: 5, unit: 'bytes' },
      gone: { value: null, unit: null },
      meter: { value: 80, unit: 'percent' },
      chart: { value: 42, unit: 'percent' },
    });

    const notDue = [query('meter', { kind: 'meter', meterKey: 'traffic', measure: 'value' }, false)];

    expect((await readings.read(context, notDue, NOW)).get('meter')).toBe('deferred');
  });
});
