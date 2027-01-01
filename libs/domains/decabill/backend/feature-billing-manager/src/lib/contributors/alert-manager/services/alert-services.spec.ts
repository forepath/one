import { randomUUID } from 'node:crypto';

import { resolvePublicWebhookAddresses } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';

import type { AlertMetricCondition, DeclaredAlertRule } from '../../../metrics/alert-rules.types';
import type { ServiceMetricsSource } from '../../../metrics/service-metrics.types';
import type { AlertChannelEntity } from '../entities/alert-channel.entity';
import type {
  AlertDeliveryEntity,
  AlertHostSampleEntity,
  AlertIncidentEntity,
} from '../entities/alert-incident.entity';
import type { AlertPresetAssignmentEntity, AlertPresetEntity } from '../entities/alert-preset.entity';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';

import { AlertAccessService } from './alert-access.service';
import { AlertChannelsService } from './alert-channels.service';
import { AlertDatasetsService } from './alert-datasets.service';
import { AlertDeliveryBusyError, AlertDeliveryRetryError, AlertDeliveryService } from './alert-delivery.service';
import { AlertEmailService } from './alert-email.service';
import { AlertEvaluatorService, fairOrder } from './alert-evaluator.service';
import { AlertEventsService } from './alert-events.service';
import { AlertIncidentsService } from './alert-incidents.service';
import { AlertLifecycleService } from './alert-lifecycle.service';
import { AlertLimitsService } from './alert-limits.service';
import { AlertPresetsService } from './alert-presets.service';
import { AlertRulesService } from './alert-rules.service';

jest.mock('@forepath/shared/backend', () => ({
  ...jest.requireActual('@forepath/shared/backend'),
  resolvePublicWebhookAddresses: jest.fn(async () => null),
}));

type Row = { id: string };

const ALICE = { userId: 'alice' };
const BOB = { userId: 'bob' };
const ADMIN = { asAdmin: true, actorUserId: 'staff' };
const NOW = new Date();
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const condition: AlertMetricCondition = {
  type: 'metric',
  dataset: { kind: 'signal', signal: 'cpu_percent' },
  aggregation: 'last',
  windowMinutes: 15,
  comparator: 'gt',
  threshold: 90,
  forMinutes: 0,
  noData: 'ignore',
};
const ruleInput = (over: object = {}) => ({
  name: 'CPU',
  severity: 'warning' as const,
  condition: condition as unknown as Record<string, unknown>,
  ...over,
});
const DECLARED: DeclaredAlertRule = {
  key: 'cpu-high',
  name: { en: 'High CPU', de: 'Hohe CPU' },
  severity: 'warning',
  condition,
};
const NOTICE: DeclaredAlertRule = {
  key: 'down',
  name: { en: 'Down', de: 'Aus' },
  severity: 'danger',
  condition: { type: 'notice', code: 'example.down' },
};

function table<T extends Row>(defaults: object = {}) {
  const rows: T[] = [];

  return {
    rows,
    add: (data: object): T => {
      const row = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...defaults, ...data } as never;

      rows.push(row);

      return { ...(row as T) };
    },
    patch: (id: string, data: object): void => {
      Object.assign(rows.find((row) => row.id === id) ?? {}, data);
    },
    drop: (id: string): void => {
      const index = rows.findIndex((row) => row.id === id);

      if (index >= 0) rows.splice(index, 1);
    },
    list: (match: (row: T) => boolean = () => true): T[] => rows.filter(match).map((row) => ({ ...row })),
  };
}

/** The services of the add-on on in-memory tables. */
function setup() {
  const channels = table<AlertChannelEntity>({
    target: {},
    enabled: true,
    isDefault: false,
    sendResolved: true,
    confirmedAt: null,
    confirmationAttempts: 0,
    confirmationSentAt: null,
    failureCount: 0,
    pausedUntil: null,
  });
  const rules = table<AlertRuleEntity>({
    state: 'ok',
    enabledOverride: false,
    mutedUntil: null,
    incidentId: null,
    sourceFailures: 0,
  });
  const presets = table<AlertPresetEntity>();
  const assignments = table<AlertPresetAssignmentEntity>();
  const incidents = table<AlertIncidentEntity>();
  const deliveries = table<AlertDeliveryEntity>({ attempts: 0 });
  const samples: AlertHostSampleEntity[] = [];
  const agentSamples: Array<{ collectedAt: Date }> = [];
  const items = new Map(
    (
      [
        ['item-a', 'alice'],
        ['item-b', 'alice'],
        ['item-x', 'bob'],
      ] as const
    ).map(([id, userId]) => [
      id as string,
      {
        id: id as string,
        subscriptionId: `sub-${id}`,
        provisioningStatus: 'active',
        providerReference: 'ref',
        displayName: `Server ${id}`,
        suspendedAt: null as Date | null,
        customerCloudAccountId: null as string | null,
        configSnapshot: { provider: 'hetzner' },
        subscription: { id: `sub-${id}`, userId: userId as string, status: 'active', planId: 'plan', number: 'SUB-1' },
      },
    ]),
  );
  const module = (moduleKey: string, name: string) => ({
    status: 'active',
    addonId: moduleKey,
    addon: { implementationType: 'module', moduleKey, name },
  });
  const addons = [module('alert-manager', 'Alerts'), module('example', 'Example')];
  const modules: Record<
    string,
    { key: string; displayName: string; alertRules?: DeclaredAlertRule[]; alertDatasets?: unknown }
  > = {
    'alert-manager': { key: 'alert-manager', displayName: 'Alerts', alertRules: [DECLARED] },
    example: { key: 'example', displayName: 'Example', alertRules: [NOTICE] },
  };
  const sources: ServiceMetricsSource[] = [];
  const meters: unknown[] = [];
  const offered = { value: true };
  const channelsRepository = {
    findByUser: async (userId: string) => channels.list((row) => row.userId === userId),
    findAll: async () => channels.list(),
    findById: async (id: string) => channels.list((row) => row.id === id)[0] ?? null,
    findOfUser: async (userId: string, ids: string[]) =>
      channels.list((row) => row.userId === userId && ids.includes(row.id)),
    ensureLogin: async (userId: string) => {
      if (!channels.rows.some((row) => row.userId === userId && row.kind === 'login_email')) {
        channels.add({ userId, kind: 'login_email', name: 'Login email', isDefault: true, confirmedAt: new Date() });
      }
    },
    create: async (data: object) => channels.add(data),
    update: async (id: string, data: object) => channels.patch(id, data),
    updateConfirmation: async (read: AlertChannelEntity, data: object) => {
      const row = channels.rows.find((entry) => entry.id === read.id);

      if (
        !row ||
        !row.confirmedAt !== !read.confirmedAt ||
        row.confirmationSentAt?.getTime() !== read.confirmationSentAt?.getTime()
      ) {
        return false;
      }

      Object.assign(row, data);

      return true;
    },
    countFailure: async (id: string, pauseAfter: number, pausedUntil: Date) => {
      const row = channels.rows.find((entry) => entry.id === id);

      if (!row) return;

      row.failureCount += 1;

      if (row.failureCount >= pauseAfter) row.pausedUntil = pausedUntil;
    },
    takeConfirmationAttempt: async (id: string, max: number) => {
      const row = channels.rows.find((entry) => entry.id === id);

      if (!row || row.confirmationAttempts >= max) return false;

      row.confirmationAttempts += 1;

      return true;
    },
    setDefault: async (userId: string, id: string) => {
      for (const row of channels.rows) if (row.userId === userId) row.isDefault = row.id === id;
    },
    delete: async (id: string) => channels.drop(id),
  };
  const rulesRepository = {
    findByItem: async (id: string) => rules.list((row) => row.subscriptionItemId === id),
    findByItems: async (ids: string[]) => rules.list((row) => ids.includes(row.subscriptionItemId)),
    findByUser: async (userId: string) => rules.list((row) => row.userId === userId),
    findLastChecks: async () => new Map<string, Date | null>(),
    findById: async (id: string) => rules.list((row) => row.id === id)[0] ?? null,
    countConfigurable: async (id: string) =>
      rules.list((row) => row.subscriptionItemId === id && row.origin !== 'predefined').length,
    create: async (data: object) => rules.add(data),
    update: async (id: string, data: object) => rules.patch(id, data),
    transition: async (rule: AlertRuleEntity, data: object) => {
      const row = rules.rows.find((entry) => entry.id === rule.id);

      if (!row || !row.enabled || row.state !== rule.state) return false;

      Object.assign(row, data);

      return true;
    },
    delete: async (id: string) => rules.drop(id),
  };
  const presetsRepository = {
    findVisibleTo: async (userId: string) => presets.list((row) => row.userId === null || row.userId === userId),
    findAll: async () => presets.list(),
    findOwnedBy: async (userId: string) => presets.list((row) => row.userId === userId),
    findById: async (id: string) => presets.list((row) => row.id === id)[0] ?? null,
    create: async (data: object) => presets.add(data),
    save: async (row: AlertPresetEntity) => {
      presets.patch(row.id, row);

      return row;
    },
    delete: async (id: string) => presets.drop(id),
    findAssignments: async (filter: Record<string, unknown>) =>
      assignments.list((row) =>
        Object.entries(filter).every(([key, value]) => (row as unknown as Record<string, unknown>)[key] === value),
      ),
    findAssignment: async (presetId: string, itemId: string) =>
      assignments.list((row) => row.presetId === presetId && row.subscriptionItemId === itemId)[0] ?? null,
    createAssignment: async (data: object) => assignments.add(data),
    updateAssignment: async (id: string, appliedVersion: number) => assignments.patch(id, { appliedVersion }),
    deleteAssignment: async (id: string) => assignments.drop(id),
  };
  const incidentsRepository = {
    findPage: async (filter: { userId?: string }) => {
      const found = incidents.list((row) => !filter.userId || row.userId === filter.userId);

      return { items: found, total: found.length };
    },
    findById: async (id: string) => incidents.list((row) => row.id === id)[0] ?? null,
    findFiringByItem: async (id: string) =>
      incidents.list((row) => row.subscriptionItemId === id && row.status === 'firing'),
    findFiringOfUser: async (userId: string, ids: string[]) =>
      incidents.list((row) => row.userId === userId && ids.includes(row.subscriptionItemId) && row.status === 'firing'),
    create: async (data: object) => incidents.add(data),
    update: async (id: string, data: object) => incidents.patch(id, data),
    end: async (id: string, data: object) => {
      const row = incidents.rows.find((entry) => entry.id === id && entry.status === 'firing');

      Object.assign(row ?? {}, data, { status: 'resolved' });

      return !!row;
    },
    deleteResolvedBefore: jest.fn(),
  };
  const deliveriesRepository = {
    findById: async (id: string) => deliveries.list((row) => row.id === id)[0] ?? null,
    findByIncidents: async (ids: string[]) => deliveries.list((row) => ids.includes(row.incidentId ?? '')),
    countSince: async (channelId: string) =>
      deliveries.list((row) => row.channelId === channelId && row.status !== 'skipped').length,
    create: async (data: object) => deliveries.add(data),
    updateQueued: async (id: string, data: object) => {
      const row = deliveries.rows.find((entry) => entry.id === id && entry.status === 'queued');

      Object.assign(row ?? {}, data);

      return !!row;
    },
    findStale: async () => deliveries.list((row) => row.status === 'queued'),
    deleteFinishedBefore: jest.fn(),
  };
  const servicesRepository = {
    findRunning: async () => [...items.values()].filter((item) => !item.suspendedAt),
    findSuspendedIds: async (ids: string[]) => new Set(ids.filter((id) => items.get(id)?.suspendedAt)),
    findPlanName: async () => 'Plan',
    findSamples: async () => samples,
    addSample: jest.fn(async (subscriptionItemId: string, collectedAt: Date, metrics: object) => {
      samples.push({ subscriptionItemId, collectedAt, metrics } as never);
    }),
    deleteSamplesBefore: jest.fn(),
  };
  const agentSamplesRepository = { findInRange: async () => agentSamples };
  const publisher = { publish: jest.fn() };
  const auditLog = { log: jest.fn() };
  const dispatcher = { publish: jest.fn() };
  const jobs = { enqueue: jest.fn() };
  const getMetrics = jest.fn(
    async (_sub: string, _item: string, _actor: object, _range: string, wants?: (t: string, k: string) => boolean) => ({
      sources: sources.filter((source) => !wants || wants(source.sourceType, source.sourceKey)),
    }),
  );
  const node = { canExecute: jest.fn(async () => true), exec: jest.fn() };
  const agents: Array<{ subscriptionItemId: string; status: string }> = [];
  let conditionListener: (signal: never) => Promise<void> = async () => undefined;
  const access = new AlertAccessService(
    {
      findById: async (id: string) =>
        [...items.values()].find((item) => item.subscriptionId === id)?.subscription ?? null,
    } as never,
    {
      findByIdAndSubscriptionId: async (id: string, subscriptionId: string) =>
        items.get(id)?.subscriptionId === subscriptionId ? items.get(id) : null,
      findByIdWithRelations: async (id: string) => items.get(id) ?? null,
      findLiveProvisionedWithActiveModule: async (userId: string) =>
        [...items.values()].filter((item) => item.subscription.userId === userId),
    } as never,
    { findActiveBySubscriptionId: async () => addons } as never,
    {
      assertAvailable: async () => {
        if (!offered.value) throw new ForbiddenException({ code: 'ADDON_NOT_OFFERED' });
      },
    } as never,
    servicesRepository as never,
  );
  const events = new AlertEventsService(publisher as never, auditLog as never);
  const emails = new AlertEmailService(
    { findByIdForTenant: async (id: string) => ({ email: `${id}@example.com` }) } as never,
    { findByUserId: async () => ({ language: 'de' }) } as never,
    dispatcher as never,
  );
  const counters = new Map<string, { count: number; expiresAt: number }>();
  const limits = new AlertLimitsService({
    take: async (key: string, max: number, periodMs: number, now: Date) => {
      const found = counters.get(key);
      const counter =
        found && found.expiresAt > now.getTime() ? found : { count: 0, expiresAt: now.getTime() + periodMs };

      if (counter.count >= max) return false;

      counters.set(key, { ...counter, count: counter.count + 1 });

      return true;
    },
    deleteExpired: jest.fn(),
  } as never);
  const delivery = new AlertDeliveryService(
    channelsRepository as never,
    deliveriesRepository as never,
    incidentsRepository as never,
    emails,
    limits,
    jobs as never,
  );
  const http = { deliver: jest.fn(async () => ({ success: true, httpStatus: 200 }) as object) };

  Object.assign(delivery, { http });

  const channelsService = new AlertChannelsService(
    channelsRepository as never,
    rulesRepository as never,
    presetsRepository as never,
    access,
    delivery,
    emails,
    events,
    limits,
  );
  const datasets = new AlertDatasetsService(
    { get: () => ({ getMetrics, buildSubscriptionMeterSummaries: async () => meters }) } as never,
    { get: (key: string) => modules[key] } as never,
    { get: () => ({ getServerMetrics: () => undefined }) } as never,
    { getProvider: () => ({ displayName: 'Hetzner' }) } as never,
  );
  const incidentsService = new AlertIncidentsService(
    incidentsRepository as never,
    deliveriesRepository as never,
    rulesRepository as never,
    delivery,
    events,
    access,
  );
  const rulesService = new AlertRulesService(
    rulesRepository as never,
    presetsRepository as never,
    servicesRepository as never,
    agentSamplesRepository as never,
    access,
    channelsService,
    datasets,
    incidentsService,
    events,
  );
  const presetsService = new AlertPresetsService(
    presetsRepository as never,
    rulesRepository as never,
    servicesRepository as never,
    access,
    rulesService,
    events,
  );
  const evaluator = new AlertEvaluatorService(
    servicesRepository as never,
    rulesRepository as never,
    access,
    rulesService,
    datasets,
    incidentsService,
    {
      onCondition: (listener: typeof conditionListener) => {
        conditionListener = listener;
      },
    } as never,
  );
  const lifecycle = new AlertLifecycleService(
    servicesRepository as never,
    rulesRepository as never,
    incidentsRepository as never,
    deliveriesRepository as never,
    { findForItems: async () => agents } as never,
    agentSamplesRepository as never,
    access,
    channelsRepository as never,
    rulesService,
    delivery,
    node as never,
    limits,
  );
  const setCpu = (value: number, at = NOW, source: Partial<ServiceMetricsSource> = {}): void => {
    sources.splice(0, sources.length, {
      sourceType: 'node-agent',
      sourceKey: 'node-agent',
      title: 'Node agent',
      status: 'ok',
      charts: [
        {
          key: 'cpu',
          title: 'CPU',
          unit: 'percent',
          series: [{ key: 'usage', label: 'Usage', points: [[at.getTime(), value]] }],
        },
      ],
      ...source,
    } as ServiceMetricsSource);
  };
  const check = async (at = NOW, itemId = 'item-a', takeRemote = () => true) => {
    const context = await access.find(`sub-${itemId}`, itemId);

    if (!context) throw new Error('No service');

    await evaluator.evaluateService(context, at, takeRemote);
  };
  const signal = (state: string, code = 'example.down', itemId = 'item-a') =>
    conditionListener({ state, moduleKey: 'example', code, subscriptionId: `sub-${itemId}`, itemId } as never);

  return {
    access,
    addons,
    agents,
    agentSamples,
    assignments,
    auditLog,
    channels,
    channelsRepository,
    channelsService,
    check,
    counters,
    datasets,
    deliveries,
    deliveriesRepository,
    delivery,
    dispatcher,
    evaluator,
    getMetrics,
    http,
    incidents,
    incidentsService,
    items,
    lifecycle,
    meters,
    modules,
    node,
    offered,
    presetsService,
    publisher,
    jobs,
    rules,
    rulesService,
    samples,
    servicesRepository,
    setCpu,
    signal,
  };
}

const eventsOf = (publisher: { publish: jest.Mock }, type: string) =>
  publisher.publish.mock.calls.filter(([name]) => name === type);

describe('access', () => {
  it('hides services of other customers and services without the add-on', async () => {
    const { access, addons } = setup();

    await expect(access.assertService('sub-item-a', 'item-a', ALICE)).resolves.toBeTruthy();
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN)).resolves.toBeTruthy();
    await expect(access.assertService('sub-item-a', 'item-a', BOB)).rejects.toMatchObject({ status: 404 });
    await expect(access.assertService('sub-item-a', 'item-a', {})).rejects.toMatchObject({ status: 404 });
    await expect(access.assertService('sub-item-x', 'item-a', ALICE)).rejects.toMatchObject({ status: 404 });

    addons.splice(0, 1);
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN)).rejects.toMatchObject({ status: 404 });
  });

  it('allows admins to read, but nobody to change a suspended service', async () => {
    const { access, items } = setup();

    (items.get('item-a') as { suspendedAt: Date | null }).suspendedAt = NOW;
    await expect(access.assertService('sub-item-a', 'item-a', ALICE)).rejects.toMatchObject({ status: 403 });
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN)).resolves.toBeTruthy();
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN, { change: true })).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe('rules on a service', () => {
  it('lists the predefined rules of active modules, locked', async () => {
    const { rulesService } = setup();
    const { rules } = await rulesService.overview('sub-item-a', 'item-a', ALICE);

    expect(rules.map((rule) => [rule.origin, rule.originName, rule.name, rule.enabled])).toEqual([
      ['predefined', 'Alerts', 'High CPU', true],
      ['predefined', 'Example', 'Down', true],
    ]);

    const id = rules[0]?.id ?? '';

    await expect(rulesService.update('sub-item-a', 'item-a', id, ruleInput(), ALICE)).rejects.toMatchObject({
      status: 409,
    });
    await expect(rulesService.remove('sub-item-a', 'item-a', id, ALICE)).rejects.toMatchObject({ status: 409 });
  });

  it('keeps the switch of a predefined rule while the declaration changes', async () => {
    const { modules, rulesService } = setup();
    const id = (await rulesService.overview('sub-item-a', 'item-a', ALICE)).rules[0]?.id ?? '';

    await expect(rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE)).resolves.toMatchObject({
      enabled: false,
      enabledOverride: true,
    });
    Object.assign(modules['alert-manager'] ?? {}, {
      alertRules: [{ ...DECLARED, name: { en: 'New name', de: 'Neu' } }],
    });
    expect((await rulesService.overview('sub-item-a', 'item-a', ALICE)).rules[0]).toMatchObject({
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

  it('draws lines for enabled threshold rules and none without the add-on or for others', async () => {
    const { addons, rulesService } = setup();

    await expect(rulesService.thresholds('sub-item-a', 'item-a', ALICE)).resolves.toMatchObject([{ threshold: 90 }]);
    await expect(rulesService.thresholds('sub-item-a', 'item-a', BOB)).resolves.toEqual([]);
    addons.splice(0, 1);
    await expect(rulesService.thresholds('sub-item-a', 'item-a', ALICE)).resolves.toEqual([]);
  });
});

describe('checking', () => {
  it('fires once, tells the default channel and resolves', async () => {
    const { check, deliveries, incidents, publisher, jobs, setCpu } = setup();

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

  it('mutes messages, and announces an alert that is still active afterwards', async () => {
    const { check, deliveries, incidents, publisher, rulesService, setCpu } = setup();
    const id = (await rulesService.overview('sub-item-a', 'item-a', ALICE)).rules[0]?.id ?? '';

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
    const { check, deliveries, incidents, rulesService, setCpu } = setup();
    const id = (await rulesService.overview('sub-item-a', 'item-a', ALICE)).rules[0]?.id ?? '';

    await rulesService.setEnabled('sub-item-a', 'item-a', id, false, ALICE);
    await rulesService.create('sub-item-a', 'item-a', ruleInput({ channelIds: [] }), ALICE);
    setCpu(95);
    await check();
    expect(incidents.rows).toHaveLength(1);
    expect(deliveries.rows).toHaveLength(0);
  });

  it('ends the alert without a message when the rule is switched off', async () => {
    const { check, deliveries, incidents, rules, rulesService, setCpu } = setup();

    setCpu(95);
    await check();
    await rulesService.setEnabled('sub-item-a', 'item-a', rules.rows[0]?.id ?? '', false, ALICE);
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'rule_disabled' }]);
    expect(deliveries.rows).toHaveLength(1);
  });

  it('asks the provider only when nothing stored has values, when due and within the budget', async () => {
    const { check, getMetrics, incidents, rules, setCpu } = setup();
    const providerCalls = () =>
      getMetrics.mock.calls.filter(([, , , , wants]) => wants?.('provider', 'hetzner')).length;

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
    const { check, getMetrics, rules, setCpu } = setup();
    const providerCalls = () =>
      getMetrics.mock.calls.filter(([, , , , wants]) => wants?.('provider', 'hetzner')).length;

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
    const { check, getMetrics, rules, rulesService, setCpu } = setup();
    const providerCalls = () =>
      getMetrics.mock.calls.filter(([, , , , wants]) => wants?.('provider', 'hetzner')).length;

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
    const { check, getMetrics, rules, rulesService, setCpu } = setup();
    const providerCalls = () =>
      getMetrics.mock.calls.filter(([, , , , wants]) => wants?.('provider', 'hetzner')).length;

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

  it('sends one provider request per service and check, for each period in turn', async () => {
    const { check, getMetrics, rules, rulesService, setCpu } = setup();
    const take = jest.fn(() => true);

    for (const windowMinutes of [120, 3 * 1440]) {
      const dto = ruleInput({ name: `Window ${windowMinutes}`, condition: { ...condition, windowMinutes } });

      await rulesService.create('sub-item-a', 'item-a', dto, ALICE);
    }

    setCpu(0, NOW, { sourceType: 'provider', sourceKey: 'hetzner', status: 'unavailable', charts: [] });

    const asked: Array<string | undefined> = [];

    for (let minute = 0; minute < 8; minute += 1) {
      getMetrics.mockClear();
      await check(later(minute), 'item-a', take);

      const ranges = getMetrics.mock.calls
        .filter(([, , , , wants]) => wants?.('provider', 'hetzner'))
        .map((call) => call[3]);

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

  it('serves the longest-waiting service first and customers in turns', () => {
    const item = (id: string, userId: string) => ({ id, subscription: { userId } }) as never;
    const order = fairOrder(
      [item('a1', 'alice'), item('a2', 'alice'), item('a3', 'alice'), item('b1', 'bob'), item('c1', 'carol')],
      new Map([
        ['a1', later(-9)],
        ['a2', later(-8)],
        ['a3', later(-10)],
        ['b1', later(-1)],
        ['c1', later(-2)],
      ]),
    );

    expect(order.map(({ id }) => id)).toEqual(['a3', 'c1', 'b1', 'a1', 'a2']);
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
    const { evaluator, getMetrics, incidents, items, setCpu } = setup();

    (items.get('item-b') as { suspendedAt: Date | null }).suspendedAt = NOW;
    setCpu(95);
    getMetrics.mockRejectedValueOnce(new Error('broken'));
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

describe('datasets', () => {
  it('offers and reads signals, charts, module datasets and usage meters', async () => {
    const { access, datasets, meters, modules, setCpu } = setup();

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
    const readings = await datasets.read(
      context,
      [
        query('module', { kind: 'module', moduleKey: 'example', datasetKey: 'web:memory' }),
        query('gone', { kind: 'module', moduleKey: 'removed', datasetKey: 'x' }),
        query('meter', { kind: 'meter', meterKey: 'traffic', measure: 'included_percent' }),
        query('chart', { kind: 'chart', sourceKey: 'node-agent', chartKey: 'cpu', seriesKey: 'usage' }),
      ],
      NOW,
    );

    expect(Object.fromEntries(readings)).toEqual({
      module: { value: 5, unit: 'bytes' },
      gone: { value: null, unit: null },
      meter: { value: 80, unit: 'percent' },
      chart: { value: 42, unit: 'percent' },
    });

    const notDue = [query('meter', { kind: 'meter', meterKey: 'traffic', measure: 'value' }, false)];

    expect((await datasets.read(context, notDue, NOW)).get('meter')).toBe('deferred');
  });
});

describe('channels', () => {
  const secretUrl = 'https://hooks.example.com/services/top-secret';

  it('starts with the login email, which cannot be deleted', async () => {
    const { channelsService } = setup();
    const [login] = await channelsService.list(ALICE);

    expect(login).toMatchObject({
      kind: 'login_email',
      address: 'alice@example.com',
      isDefault: true,
      confirmed: true,
    });
    await expect(channelsService.remove(login?.id ?? '', ALICE)).rejects.toMatchObject({ status: 409 });
  });

  it('never returns the address of a webhook, and its secret only once', async () => {
    const { auditLog, channelsService, publisher } = setup();
    const created = await channelsService.create({ kind: 'webhook', name: 'Ops', url: secretUrl }, ALICE);

    expect(created.signingSecret).toMatch(/^whsec_/);
    expect(JSON.stringify(created)).not.toContain('top-secret');

    const listed = JSON.stringify(await channelsService.list(ALICE));

    expect(listed).not.toContain('top-secret');
    expect(listed).not.toContain('whsec_');
    expect(JSON.stringify([auditLog.log.mock.calls, publisher.publish.mock.calls])).not.toMatch(/top-secret|whsec_/);

    const rotated = await channelsService.rotateSecret(created.id, ALICE);

    expect(rotated.signingSecret).toMatch(/^whsec_/);
    expect(rotated.signingSecret).not.toBe(created.signingSecret);
  });

  it('refuses addresses inside the network', async () => {
    const { channels, channelsService } = setup();

    jest.mocked(resolvePublicWebhookAddresses).mockRejectedValueOnce(new Error('private'));
    await expect(
      channelsService.create({ kind: 'webhook', name: 'x', url: 'https://10.0.0.1/' }, ALICE),
    ).rejects.toMatchObject({ response: { code: 'address_refused' } });
    expect(channels.rows.filter((row) => row.kind === 'webhook')).toHaveLength(0);
  });

  it('sends a code to other emails and uses them only after confirmation', async () => {
    const { channelsService, dispatcher } = setup();
    const created = await channelsService.create({ kind: 'email', name: 'Ops', email: 'ops@example.com' }, ALICE);
    const sent = dispatcher.publish.mock.calls[0]?.[0];

    expect(sent).toMatchObject({ to: 'ops@example.com', templateKey: 'alert-channel-code', language: 'de' });
    expect(created.confirmed).toBe(false);
    await expect(channelsService.test(created.id, ALICE)).rejects.toMatchObject({ status: 409 });
    await expect(channelsService.setDefault(created.id, ALICE)).rejects.toMatchObject({ status: 409 });
    // Nobody can use the form to flood an address.
    await expect(channelsService.requestCode(created.id, ALICE)).rejects.toMatchObject({
      response: { code: 'code_recent' },
    });
    await expect(channelsService.update(created.id, { email: 'b@example.com' }, ALICE)).rejects.toMatchObject({
      response: { code: 'code_recent' },
    });
    expect(dispatcher.publish).toHaveBeenCalledTimes(1);

    await expect(channelsService.confirm(created.id, 'WRONG1', ALICE)).rejects.toMatchObject({
      response: { code: 'code_invalid' },
    });
    await expect(channelsService.confirm(created.id, sent.templateContext.code, ALICE)).resolves.toMatchObject({
      confirmed: true,
    });
  });

  it('stops guessing and expires codes', async () => {
    const { channelsService, dispatcher } = setup();
    const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email: 'ops@example.com' }, ALICE);
    const code = dispatcher.publish.mock.calls[0]?.[0].templateContext.code as string;
    const expired = { response: { code: 'code_expired' } };

    await expect(channelsService.confirm(id, code, ALICE, later(16))).rejects.toMatchObject(expired);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(channelsService.confirm(id, 'WRONG1', ALICE)).rejects.toMatchObject({
        response: { code: 'code_invalid' },
      });
    }

    await expect(channelsService.confirm(id, code, ALICE)).rejects.toMatchObject(expired);
  });

  it('never confirms an address that was changed meanwhile', async () => {
    const { channels, channelsRepository, channelsService, dispatcher } = setup();
    const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email: 'own@example.com' }, ALICE);
    const code = dispatcher.publish.mock.calls[0]?.[0].templateContext.code as string;
    const takeAttempt = channelsRepository.takeConfirmationAttempt;

    // The address changes after the code was read and before the confirmation is written.
    channelsRepository.takeConfirmationAttempt = async (...args) => {
      channels.patch(id, { target: { email: 'stranger@example.com' }, confirmationSentAt: later(1) });

      return await takeAttempt(...args);
    };

    await expect(channelsService.confirm(id, code, ALICE)).rejects.toMatchObject({
      response: { code: 'code_expired' },
    });
    expect(channels.rows.find((row) => row.id === id)?.confirmedAt).toBeNull();
  });

  it('sends one code when two are requested at once', async () => {
    const { channels, channelsService, dispatcher } = setup();
    const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email: 'ops@example.com' }, ALICE);

    channels.patch(id, { confirmationSentAt: later(-5) });

    const results = await Promise.allSettled([
      channelsService.requestCode(id, ALICE),
      channelsService.requestCode(id, ALICE),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(dispatcher.publish).toHaveBeenCalledTimes(2);
  });

  it('limits codes per address and customer, also when channels are deleted in between', async () => {
    const { channels, channelsService, counters, dispatcher } = setup();
    const createAndDelete = async (email: string, actor = ALICE) => {
      const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email }, actor);

      await channelsService.remove(id, actor);
    };
    const refused = { response: { code: 'code_limit' } };

    await createAndDelete('stranger@example.com');
    await createAndDelete('Stranger+1@example.com');
    await createAndDelete('stranger@example.com', BOB);
    await expect(createAndDelete('stranger+2@example.com')).rejects.toMatchObject(refused);
    await expect(createAndDelete('stranger@example.com', BOB)).rejects.toMatchObject(refused);
    expect(dispatcher.publish).toHaveBeenCalledTimes(3);
    expect(channels.rows.filter((row) => row.kind === 'email')).toHaveLength(0);
    expect([...counters.keys()].join()).not.toContain('stranger');

    // Three requests of the customer were counted above.
    for (let index = 0; index < 17; index += 1) await createAndDelete(`other${index}@example.com`);

    await expect(createAndDelete('last@example.com')).rejects.toMatchObject(refused);
  });

  it('counts every spelling of an address as one', async () => {
    const { channels, channelsService } = setup();
    const create = (email: string, actor = ALICE) =>
      channelsService.create({ kind: 'email', name: 'Ops', email }, actor);
    const refused = { response: { code: 'code_limit' } };

    for (const [spellings, extra] of [
      [['a@example.com', 'a@exam\u00adple.com', 'a@\uff45xample.com'], 'a@example.com.'],
      [['j.doe@gmail.com', 'jdoe@googlemail.com', 'jd.oe+x@gmail.com'], 'j.d.o.e@googlemail.com'],
      [['b@example.org', '\uff42@example.org', 'b\u00ad@example.org'], 'B@example.org'],
    ] as Array<[string[], string]>) {
      for (const email of spellings) await create(email);

      await expect(create(extra, BOB)).rejects.toMatchObject(refused);
    }

    expect(channels.rows.filter((row) => row.target.email === 'a@example.com')).toHaveLength(3);
  });

  it('lets nobody use up the codes for the login email of a customer', async () => {
    const { channelsService } = setup();
    const create = (actor: typeof ALICE) =>
      channelsService.create({ kind: 'email', name: 'Ops', email: 'alice@example.com' }, actor);

    for (let index = 0; index < 3; index += 1) await create(BOB);

    await expect(create(BOB)).rejects.toMatchObject({ response: { code: 'code_limit' } });

    for (let index = 0; index < 5; index += 1) await expect(create(ALICE)).resolves.toBeTruthy();
  });

  it('checks at most two addresses of a customer at once, with a time limit', async () => {
    const { channelsService } = setup();
    const answers: Array<() => void> = [];
    const create = (actor: typeof ALICE) => channelsService.create({ kind: 'slack', name: 'x', url: secretUrl }, actor);
    const resolve = jest.mocked(resolvePublicWebhookAddresses);

    resolve.mockClear();

    for (let index = 0; index < 3; index += 1) {
      resolve.mockImplementationOnce(() => new Promise((done) => answers.push(() => done(null))));
    }

    const running = [create(ALICE), create(ALICE)];

    await new Promise(setImmediate);
    await expect(create(ALICE)).rejects.toMatchObject({ response: { code: 'address_check_busy' } });
    running.push(create(BOB));
    await new Promise(setImmediate);
    expect(resolve).toHaveBeenCalledTimes(3);
    expect(resolve).toHaveBeenCalledWith(secretUrl, expect.any(AbortSignal));
    answers.forEach((answer) => answer());
    await Promise.all(running);
    await expect(create(ALICE)).resolves.toBeTruthy();
  });

  it('refuses names that could fake the text around them', async () => {
    const { channelsService, presetsService, rulesService } = setup();
    const invalid = { response: { code: 'invalid_name' } };

    for (const name of ['a\nb', 'a\u202eb', 'a\u0000b', '  ']) {
      await expect(channelsService.create({ kind: 'slack', name, url: secretUrl }, ALICE)).rejects.toMatchObject(
        invalid,
      );
      await expect(rulesService.create('sub-item-a', 'item-a', ruleInput({ name }), ALICE)).rejects.toMatchObject(
        invalid,
      );
      await expect(presetsService.create({ name, rules: [ruleInput()] } as never, ALICE)).rejects.toMatchObject(
        invalid,
      );
    }
  });

  it('hides channels of others, and needs an offered add-on for changes', async () => {
    const { channelsService, offered } = setup();
    const { id } = await channelsService.create({ kind: 'slack', name: 'Ops', url: secretUrl }, ALICE);

    for (const call of [
      () => channelsService.update(id, { name: 'x' }, BOB),
      () => channelsService.remove(id, BOB),
      () => channelsService.test(id, BOB),
      () => channelsService.setDefault(id, BOB),
      () => channelsService.confirm(id, 'x', BOB),
      () => channelsService.rotateSecret(id, BOB),
      () => channelsService.requestCode(id, BOB),
    ]) {
      await expect(call()).rejects.toMatchObject({ status: 404 });
    }

    offered.value = false;
    await expect(channelsService.create({ kind: 'slack', name: 'x', url: secretUrl }, ALICE)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('falls back to the default channel when a channel in use is deleted', async () => {
    const { channels, channelsService, rules, rulesService } = setup();
    const { id } = await channelsService.create({ kind: 'slack', name: 'Ops', url: secretUrl }, ALICE);

    await channelsService.setDefault(id, ALICE);
    await rulesService.create('sub-item-a', 'item-a', ruleInput({ channelIds: [id] }), ALICE);
    await channelsService.remove(id, ALICE);
    expect(rules.rows[0]?.channelIds).toBeNull();
    expect(channels.rows).toMatchObject([{ kind: 'login_email', isDefault: true }]);
  });

  it('limits the number of channels', async () => {
    const { channelsService } = setup();

    process.env['BILLING_ALERTS_MAX_CHANNELS'] = '1';

    try {
      await channelsService.create({ kind: 'slack', name: 'a', url: secretUrl }, ALICE);
      await expect(channelsService.create({ kind: 'slack', name: 'b', url: secretUrl }, ALICE)).rejects.toMatchObject({
        status: 409,
      });
    } finally {
      delete process.env['BILLING_ALERTS_MAX_CHANNELS'];
    }
  });
});

describe('sending', () => {
  const withWebhook = async () => {
    const env = setup();
    const url = 'https://hooks.example.com/x';
    const { id } = await env.channelsService.create({ kind: 'webhook', name: 'Ops', url }, ALICE);

    await env.channelsService.test(id, ALICE);

    return { ...env, id, deliveryId: env.deliveries.rows[0]?.id ?? '' };
  };
  /** An alert message (not a test) to a new webhook of a customer. */
  const alertTo = async (env: ReturnType<typeof setup>, userId = 'alice') => {
    const actor = { userId };
    const url = 'https://hooks.example.com/x';
    const { id } = await env.channelsService.create({ kind: 'webhook', name: 'Ops', url }, actor);
    const incident = env.incidents.add({ userId, severity: 'warning', ruleName: 'CPU', startedAt: NOW });

    return {
      id,
      send: async (): Promise<string> => {
        await env.delivery.queueIncident(incident, 'triggered', [id]);

        return env.deliveries.rows.at(-1)?.id ?? '';
      },
      channel: () => env.channels.rows.find((row) => row.id === id),
    };
  };
  const NO_ANSWER = { success: false, errorMessage: 'Webhook delivery timed out' };

  it('signs webhooks and records the result', async () => {
    const { channels, deliveries, delivery, deliveryId, http, id } = await withWebhook();

    await delivery.deliver(deliveryId);
    expect(http.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://hooks.example.com/x',
        headers: expect.objectContaining({ 'Forepath-Signature': expect.any(String), 'Forepath-Event-Id': deliveryId }),
      }),
    );
    expect(deliveries.rows).toMatchObject([{ status: 'sent', httpStatus: 200, attempts: 1 }]);
    expect(channels.rows.find((row) => row.id === id)).toMatchObject({ lastStatus: 'sent', lastError: null });
    await delivery.deliver(deliveryId);
    expect(http.deliver).toHaveBeenCalledTimes(1);
  });

  it('tries three times and keeps answers of the receiver to itself', async () => {
    const env = setup();
    const { deliveries, delivery, http } = env;
    const deliveryId = await (await alertTo(env)).send();

    http.deliver.mockResolvedValue({ success: false, httpStatus: 500, errorMessage: 'internal stack trace' });
    await expect(delivery.deliver(deliveryId)).rejects.toBeInstanceOf(AlertDeliveryRetryError);
    await expect(delivery.deliver(deliveryId)).rejects.toBeInstanceOf(AlertDeliveryRetryError);
    await delivery.deliver(deliveryId);
    expect(deliveries.rows).toMatchObject([{ status: 'failed', error: 'rejected', attempts: 3 }]);
    expect(JSON.stringify(deliveries.rows)).not.toContain('stack');
  });

  it('sends a test once, with a short time limit', async () => {
    const { deliveries, delivery, deliveryId, http, jobs } = await withWebhook();

    http.deliver.mockResolvedValue(NO_ANSWER);
    await delivery.deliver(deliveryId);
    expect(http.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ timeoutMs: 5_000, signal: expect.any(AbortSignal) }),
    );
    expect(deliveries.rows).toMatchObject([{ status: 'failed', error: 'timeout', attempts: 1 }]);
    expect(jobs.enqueue.mock.calls[0]?.[2]).toMatchObject({ attempts: 1 });
  });

  it('runs at most two requests of a customer at once, and others meanwhile', async () => {
    const env = setup();
    const alice = await alertTo(env);
    const bob = await alertTo(env, 'bob');
    const answers: Array<() => void> = [];

    env.http.deliver.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve({ success: true, httpStatus: 200 }))),
    );

    const third = [await alice.send(), await alice.send(), await alice.send()];
    const running = third.slice(0, 2).map((id) => env.delivery.deliver(id));

    await new Promise(setImmediate);
    await expect(env.delivery.deliver(third[2] ?? '')).rejects.toBeInstanceOf(AlertDeliveryBusyError);
    // Waiting is not an attempt.
    expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'queued', attempts: 0 });

    running.push(env.delivery.deliver(await bob.send()));
    await new Promise(setImmediate);
    expect(answers).toHaveLength(3);
    answers.forEach((answer) => answer());
    await Promise.all(running);
    env.http.deliver.mockResolvedValue({ success: true, httpStatus: 200 });
    await env.delivery.deliver(third[2] ?? '');
    expect(env.deliveries.rows.every((row) => row.status === 'sent')).toBe(true);
  });

  it('pauses a channel that never answers until a test arrives', async () => {
    const env = setup();
    const { id, send, channel } = await alertTo(env);

    env.http.deliver.mockResolvedValue(NO_ANSWER);

    for (let message = 0; message < 3; message += 1) {
      expect(channel()?.pausedUntil).toBeNull();
      const deliveryId = await send();

      env.deliveries.patch(deliveryId, { attempts: 2 });
      await env.delivery.deliver(deliveryId);
    }

    await send();
    expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'skipped', error: 'channel_paused' });
    expect((await env.channelsService.list(ALICE)).find((row) => row.id === id)?.pausedUntil).toEqual(
      expect.any(String),
    );

    env.http.deliver.mockResolvedValue({ success: true, httpStatus: 200 });
    await env.channelsService.test(id, ALICE);
    await env.delivery.deliver(env.deliveries.rows.at(-1)?.id ?? '');
    expect(channel()).toMatchObject({ pausedUntil: null, failureCount: 0, lastStatus: 'sent' });
  });

  it('refuses a message over the share before any query', async () => {
    const env = setup();
    const { send } = await alertTo(env);
    const answers: Array<() => void> = [];

    env.http.deliver.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve({ success: true, httpStatus: 200 }))),
    );

    const running = [await send(), await send()].map((id) => env.delivery.deliver(id, 'alice'));

    await new Promise(setImmediate);
    expect(env.jobs.enqueue.mock.calls[0]?.[1]).toMatchObject({ shareOf: 'alice' });

    const find = jest.spyOn(env.deliveriesRepository, 'findById');

    await expect(env.delivery.deliver('third', 'alice')).rejects.toBeInstanceOf(AlertDeliveryBusyError);
    expect(find).not.toHaveBeenCalled();
    answers.forEach((answer) => answer());
    await Promise.all(running);
  });

  it('pauses after errors of the server, and a new address does not start from zero', async () => {
    const env = setup();
    const { id, send, channel } = await alertTo(env);
    const fail = async (httpStatus: number) => {
      env.http.deliver.mockResolvedValue({ success: false, httpStatus });
      const deliveryId = await send();

      env.deliveries.patch(deliveryId, { attempts: 2 });
      await env.delivery.deliver(deliveryId);
    };

    await fail(404);
    expect(channel()?.failureCount).toBe(0);

    for (let message = 0; message < 3; message += 1) await fail(503);

    expect(channel()?.pausedUntil).toBeInstanceOf(Date);

    for (let change = 0; change < 5; change += 1) {
      await env.channelsService.update(id, { url: `https://hooks.example.com/${change}` }, ALICE);
      expect(channel()?.pausedUntil).toBeNull();
      await fail(503);
      expect(channel()?.pausedUntil).toBeInstanceOf(Date);
    }

    await env.channelsService.update(id, { url: 'https://hooks.example.com/last' }, ALICE);
    expect(channel()?.pausedUntil).toBeInstanceOf(Date);
  });

  it('counts the messages of a customer over all channels, also deleted ones', async () => {
    const env = setup();

    process.env['BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR'] = '2';

    try {
      const first = await alertTo(env);

      await first.send();
      await first.send();
      await env.channelsService.remove(first.id, ALICE);
      await (await alertTo(env)).send();
      expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'skipped', error: 'rate_limited' });
      await (await alertTo(env, 'bob')).send();
      expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'queued' });
    } finally {
      delete process.env['BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR'];
    }
  });

  it('does not repeat refused addresses', async () => {
    const { deliveries, delivery, deliveryId, http } = await withWebhook();

    http.deliver.mockResolvedValue({ success: false, errorMessage: 'Webhook URL is not allowed' });
    await delivery.deliver(deliveryId);
    expect(deliveries.rows).toMatchObject([{ status: 'failed', error: 'address_refused', attempts: 1 }]);
  });

  it('leaves messages over the hourly limit out', async () => {
    const { channelsService, deliveries, id } = await withWebhook();

    process.env['BILLING_ALERTS_MESSAGES_PER_HOUR'] = '1';

    try {
      await channelsService.test(id, ALICE);
      expect(deliveries.rows[1]).toMatchObject({ status: 'skipped', error: 'rate_limited' });
    } finally {
      delete process.env['BILLING_ALERTS_MESSAGES_PER_HOUR'];
    }
  });

  it('sends the login email to the current address, and nothing to switched off channels', async () => {
    const { channelsService, check, deliveries, delivery, dispatcher, setCpu } = setup();

    setCpu(95);
    await check();
    await delivery.deliver(deliveries.rows[0]?.id ?? '');
    expect(dispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'alice@example.com', templateKey: 'alert-message', language: 'de' }),
    );

    const [login] = await channelsService.list(ALICE);

    await channelsService.update(login?.id ?? '', { enabled: false }, ALICE);
    setCpu(5, later(1));
    await check(later(1));
    expect(deliveries.rows[1]).toMatchObject({ kind: 'resolved', status: 'skipped', error: 'channel_disabled' });
  });

  it('survives a queue that is down and queues the message again', async () => {
    const { check, deliveries, lifecycle, jobs, setCpu } = setup();

    jobs.enqueue.mockRejectedValueOnce(new Error('down'));
    setCpu(95);
    await check();
    expect(deliveries.rows).toMatchObject([{ status: 'queued' }]);
    await lifecycle.maintain(later(10));
    expect(jobs.enqueue).toHaveBeenCalledTimes(2);
  });
});

describe('presets', () => {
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

describe('history', () => {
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

describe('add-on on a service', () => {
  const output = 'DECABILL_HOST_METRICS\ncpu=5\nload1=1\n';

  it('collects server metrics only where no agent reports them', async () => {
    const { agents, agentSamples, lifecycle, node, servicesRepository } = setup();
    const collected = () => servicesRepository.addSample.mock.calls.map(([itemId]) => itemId);

    node.exec.mockResolvedValue({ stdout: output });
    agents.push({ subscriptionItemId: 'item-a', status: 'enrolled' });
    agentSamples.push({ collectedAt: NOW });
    await lifecycle.collectTenant(NOW);
    expect(collected()).toEqual(['item-b', 'item-x']);
    // An agent that stopped reporting is replaced.
    agentSamples.length = 0;
    await lifecycle.collectTenant(later(5));
    expect(collected()).toContain('item-a');
  });

  it('asks unreachable servers less often', async () => {
    const { lifecycle, node } = setup();

    node.exec.mockRejectedValue(new Error('timeout'));
    await lifecycle.collectTenant(NOW);
    await lifecycle.collectTenant(later(5));
    expect(node.exec).toHaveBeenCalledTimes(3);
    await lifecycle.collectTenant(later(15));
    expect(node.exec).toHaveBeenCalledTimes(6);
  });

  it('shows the collected values as charts', async () => {
    const { lifecycle, samples } = setup();
    const charts = async () =>
      (await lifecycle.metrics('item-a', { from: NOW, to: NOW } as never)).map(({ key }) => key);

    await expect(charts()).resolves.toEqual([]);
    samples.push({ collectedAt: NOW, metrics: { at: NOW.getTime(), cpuPercent: 5 } } as never);
    await expect(charts()).resolves.toContain('cpu');
  });

  it('creates the default channel at the start and ends running alerts at the end', async () => {
    const { channels, check, incidents, lifecycle, rules, setCpu } = setup();

    await lifecycle.provision({ subscriptionId: 'sub-item-a', subscriptionItemId: 'item-a' });
    expect(channels.rows).toHaveLength(1);
    setCpu(95);
    await check();
    await expect(lifecycle.summary('item-a')).resolves.toEqual({ firing: 1 });
    await lifecycle.teardown({ subscriptionItemId: 'item-a' });
    expect(incidents.rows).toMatchObject([{ status: 'resolved', endReason: 'service_ended' }]);
    expect(rules.rows.length).toBeGreaterThan(0);
  });

  it('reports running alerts of the given services as tasks of the customer', async () => {
    const { check, incidents, lifecycle, rules, setCpu } = setup();
    const service = (itemId: string) => ({ itemId, subscriptionId: `sub-${itemId}`, name: itemId });
    const tasks = async (userId: string, itemIds: string[], limit = 10) =>
      await lifecycle.customerTasks({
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
