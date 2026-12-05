const setGauge = jest.fn();
const shouldCollectOtelDbMetrics = jest.fn();

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({
  setGauge: (...args: unknown[]) => setGauge(...args),
  shouldCollectOtelDbMetrics: (...args: unknown[]) => shouldCollectOtelDbMetrics(...args),
}));

import { readActionCenterMetricsIntervalMs } from '../constants/action-center.constants';
import type { ActionCenterModuleOptions } from '../interfaces/action-center-module.options';
import type { ActionCenterGroup, ActionCenterSnapshot } from '../interfaces/action-center.types';

import { ActionCenterMetricsCollector } from './action-center-metrics.collector';

function group(overrides: Partial<ActionCenterGroup>): ActionCenterGroup {
  return {
    type: 'decabill.invoices.unsent',
    category: 'receivables',
    severity: 'warning',
    kind: 'task',
    audience: 'administrative',
    total: 1,
    items: [{ id: 'inv-1', params: { number: 'R-1', customerName: 'Jane Doe' } }],
    params: { secretish: 'x' },
    ...overrides,
  };
}

function snapshot(scopeKey: string, groups: ActionCenterGroup[]): ActionCenterSnapshot {
  return { scopeKey, generatedAt: new Date().toISOString(), fingerprint: 'f', groups };
}

function createCollector(options: Partial<ActionCenterModuleOptions> = {}, tenantScoped = true) {
  const actionCenter = {
    getSnapshot: jest.fn(),
    claimWiring: jest.fn().mockReturnValue(true),
  };
  const moduleOptions: ActionCenterModuleOptions = {
    applicationId: 'decabill',
    resolveScopeKey: () => 'default',
    metrics: {
      meterName: 'forepath.decabill',
      gaugeName: 'decabill.action_center.items',
      listScopes: () => ['default', 'acme'],
      tenantScoped,
    },
    ...options,
  };
  const collector = new ActionCenterMetricsCollector(moduleOptions, actionCenter as never);

  return { collector, actionCenter };
}

describe('ActionCenterMetricsCollector', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('exports group totals per scope with low-cardinality labels and tenant_id in tenant scope', async () => {
    const { collector, actionCenter } = createCollector();

    actionCenter.getSnapshot.mockImplementation(async (scopeKey: string) =>
      snapshot(scopeKey, [
        group({ total: 3 }),
        group({
          type: 'decabill.setup.issuer',
          category: 'setup',
          kind: 'setup',
          severity: 'info',
          total: 1,
          items: [],
        }),
      ]),
    );

    await collector.collect();

    expect(actionCenter.getSnapshot).toHaveBeenCalledWith('default');
    expect(actionCenter.getSnapshot).toHaveBeenCalledWith('acme');
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.action_center.items', 3, {
      type: 'decabill.invoices.unsent',
      category: 'receivables',
      severity: 'warning',
      kind: 'task',
      tenant_id: 'acme',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.action_center.items', 1, {
      type: 'decabill.setup.issuer',
      category: 'setup',
      severity: 'info',
      kind: 'setup',
      tenant_id: 'default',
    });

    // Never items, params or audience in labels.
    for (const call of setGauge.mock.calls) {
      expect(Object.keys(call[3]).sort()).toEqual(['category', 'kind', 'severity', 'tenant_id', 'type']);
    }
  });

  it('omits tenant_id for instance-scoped products', async () => {
    const { collector, actionCenter } = createCollector(
      {
        applicationId: 'agenstra',
        metrics: {
          meterName: 'forepath.agenstra',
          gaugeName: 'agenstra.action_center.items',
          listScopes: () => ['instance'],
        },
      },
      false,
    );

    actionCenter.getSnapshot.mockResolvedValue(
      snapshot('instance', [group({ type: 'agenstra.runs.failed', total: 2 })]),
    );

    await collector.collect();

    expect(setGauge).toHaveBeenCalledTimes(1);
    expect(setGauge).toHaveBeenCalledWith('forepath.agenstra', 'agenstra.action_center.items', 2, {
      type: 'agenstra.runs.failed',
      category: 'receivables',
      severity: 'warning',
      kind: 'task',
    });
  });

  it('resets series that disappeared since the last run to 0', async () => {
    const { collector, actionCenter } = createCollector({
      metrics: {
        meterName: 'forepath.decabill',
        gaugeName: 'decabill.action_center.items',
        listScopes: () => ['default'],
        tenantScoped: true,
      },
    });

    actionCenter.getSnapshot.mockResolvedValueOnce(snapshot('default', [group({ total: 4 })]));
    await collector.collect();
    setGauge.mockClear();

    actionCenter.getSnapshot.mockResolvedValueOnce(snapshot('default', []));
    await collector.collect();

    expect(setGauge).toHaveBeenCalledTimes(1);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.action_center.items', 0, {
      type: 'decabill.invoices.unsent',
      category: 'receivables',
      severity: 'warning',
      kind: 'task',
      tenant_id: 'default',
    });
  });

  it('is fail-open: a failing scope does not stop the others', async () => {
    const { collector, actionCenter } = createCollector();

    actionCenter.getSnapshot.mockImplementation(async (scopeKey: string) => {
      if (scopeKey === 'default') {
        throw new Error('db down');
      }

      return snapshot(scopeKey, [group({ total: 1 })]);
    });

    await expect(collector.collect()).resolves.toBeUndefined();
    expect(setGauge).toHaveBeenCalledWith(
      'forepath.decabill',
      'decabill.action_center.items',
      1,
      expect.objectContaining({ tenant_id: 'acme' }),
    );
  });

  it('does not schedule anything when OTEL DB metrics are not collected (disabled or worker process)', () => {
    jest.useFakeTimers();
    shouldCollectOtelDbMetrics.mockReturnValue(false);

    const { collector, actionCenter } = createCollector();

    collector.onModuleInit();
    jest.advanceTimersByTime(3_600_000);

    expect(actionCenter.claimWiring).not.toHaveBeenCalled();
    expect(actionCenter.getSnapshot).not.toHaveBeenCalled();
    collector.onModuleDestroy();
  });

  it('collects on a timer when enabled and stops on module destroy', async () => {
    jest.useFakeTimers();
    shouldCollectOtelDbMetrics.mockReturnValue(true);

    const { collector, actionCenter } = createCollector();

    actionCenter.getSnapshot.mockResolvedValue(snapshot('default', []));
    collector.onModuleInit();

    expect(actionCenter.claimWiring).toHaveBeenCalledWith('otel-action-center-metrics');

    await jest.advanceTimersByTimeAsync(15_000);
    expect(actionCenter.getSnapshot).toHaveBeenCalled();

    collector.onModuleDestroy();
    actionCenter.getSnapshot.mockClear();
    await jest.advanceTimersByTimeAsync(3_600_000);
    expect(actionCenter.getSnapshot).not.toHaveBeenCalled();
  });

  it('skips when another module instance already claimed the collection', () => {
    jest.useFakeTimers();
    shouldCollectOtelDbMetrics.mockReturnValue(true);

    const { collector, actionCenter } = createCollector();

    actionCenter.claimWiring.mockReturnValue(false);
    collector.onModuleInit();
    jest.advanceTimersByTime(3_600_000);

    expect(actionCenter.getSnapshot).not.toHaveBeenCalled();
  });
});

describe('readActionCenterMetricsIntervalMs', () => {
  it('defaults to 300 seconds and clamps values', () => {
    expect(readActionCenterMetricsIntervalMs({})).toBe(300_000);
    expect(readActionCenterMetricsIntervalMs({ OTEL_ACTION_CENTER_INTERVAL_SECONDS: 'abc' })).toBe(300_000);
    expect(readActionCenterMetricsIntervalMs({ OTEL_ACTION_CENTER_INTERVAL_SECONDS: '60' })).toBe(60_000);
    expect(readActionCenterMetricsIntervalMs({ OTEL_ACTION_CENTER_INTERVAL_SECONDS: '5' })).toBe(30_000);
    expect(readActionCenterMetricsIntervalMs({ OTEL_ACTION_CENTER_INTERVAL_SECONDS: '999999' })).toBe(86_400_000);
  });
});
