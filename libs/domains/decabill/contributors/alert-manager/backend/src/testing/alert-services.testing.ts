import type { DeclaredAlertRule, ServiceMetricsSource } from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException } from '@nestjs/common';

import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import { AlertManagerAddon } from '../contributions/alert-manager.addon';
import { AlertChannelEntity } from '../entities/alert-channel.entity';
import { AlertDeliveryEntity } from '../entities/alert-delivery.entity';
import { AlertHostSampleEntity } from '../entities/alert-host-sample.entity';
import { AlertIncidentEntity } from '../entities/alert-incident.entity';
import { AlertPresetAssignmentEntity } from '../entities/alert-preset-assignment.entity';
import { AlertPresetEntity } from '../entities/alert-preset.entity';
import { AlertRuleEntity } from '../entities/alert-rule.entity';
import { AlertMaintenanceJob } from '../jobs/alert-maintenance.job';
import { AlertAccessService } from '../services/alert-access.service';
import { AlertChannelsService } from '../services/alert-channels.service';
import { AlertDatasetsService } from '../services/alert-datasets.service';
import { AlertDeliveryService } from '../services/alert-delivery.service';
import { AlertEmailService } from '../services/alert-email.service';
import { AlertEvaluatorService } from '../services/alert-evaluator.service';
import { AlertEventsService } from '../services/alert-events.service';
import { AlertHostSamplesService } from '../services/alert-host-samples.service';
import { AlertIncidentsService } from '../services/alert-incidents.service';
import { AlertLimitsService } from '../services/alert-limits.service';
import { AlertOverviewService } from '../services/alert-overview.service';
import { AlertPresetsService } from '../services/alert-presets.service';
import { AlertReadingsService } from '../services/alert-readings.service';
import { AlertRulesService } from '../services/alert-rules.service';

import { NOW, DECLARED, NOTICE } from './alert-fixtures.testing';
import type { AlertServices } from './alert-services-types.testing';
import { memoryTable } from './memory-table.testing';

/** The services of the add-on on in-memory tables. */
export function setup(): AlertServices {
  const settings = ALERT_SETTINGS.values;
  const channels = memoryTable<AlertChannelEntity>({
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
  const rules = memoryTable<AlertRuleEntity>({
    state: 'ok',
    enabledOverride: false,
    mutedUntil: null,
    incidentId: null,
    sourceFailures: 0,
  });
  const presets = memoryTable<AlertPresetEntity>();
  const assignments = memoryTable<AlertPresetAssignmentEntity>();
  const incidents = memoryTable<AlertIncidentEntity>();
  const deliveries = memoryTable<AlertDeliveryEntity>({ attempts: 0 });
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
  const module = (moduleKey: string, name: string): AlertServices['addons'][number] => ({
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
    listByUser: async (userId: string) => channels.list((row) => row.userId === userId),
    listAll: async () => channels.list(),
    findById: async (id: string) => channels.list((row) => row.id === id)[0] ?? null,
    listOfUser: async (userId: string, ids: string[]) =>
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
    listByItem: async (id: string) => rules.list((row) => row.subscriptionItemId === id),
    listByItems: async (ids: string[]) => rules.list((row) => ids.includes(row.subscriptionItemId)),
    listByUser: async (userId: string) => rules.list((row) => row.userId === userId),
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
    listVisibleTo: async (userId: string) => presets.list((row) => row.userId === null || row.userId === userId),
    listAll: async () => presets.list(),
    listOwnedBy: async (userId: string) => presets.list((row) => row.userId === userId),
    findById: async (id: string) => presets.list((row) => row.id === id)[0] ?? null,
    create: async (data: object) => presets.add(data),
    save: async (row: AlertPresetEntity) => {
      presets.patch(row.id, row);

      return row;
    },
    delete: async (id: string) => presets.drop(id),
    listAssignments: async (filter: Record<string, unknown>) =>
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
    getPage: async (filter: { userId?: string }) => {
      const found = incidents.list((row) => !filter.userId || row.userId === filter.userId);

      return { items: found, total: found.length };
    },
    findById: async (id: string) => incidents.list((row) => row.id === id)[0] ?? null,
    listFiringByItem: async (id: string) =>
      incidents.list((row) => row.subscriptionItemId === id && row.status === 'firing'),
    listFiringOfUser: async (userId: string, ids: string[]) =>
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
    listByIncidents: async (ids: string[]) => deliveries.list((row) => ids.includes(row.incidentId ?? '')),
    countSince: async (channelId: string) =>
      deliveries.list((row) => row.channelId === channelId && row.status !== 'skipped').length,
    create: async (data: object) => deliveries.add(data),
    updateQueued: async (id: string, data: object) => {
      const row = deliveries.rows.find((entry) => entry.id === id && entry.status === 'queued');

      Object.assign(row ?? {}, data);

      return !!row;
    },
    listStale: async () => deliveries.list((row) => row.status === 'queued'),
    deleteFinishedBefore: jest.fn(),
  };
  const samplesRepository = {
    listInRange: async () => samples,
    addSample: jest.fn(async (subscriptionItemId: string, collectedAt: Date, metrics: object) => {
      samples.push({ subscriptionItemId, collectedAt, metrics } as never);
    }),
    deleteSamplesBefore: jest.fn(),
  };
  const agentsApi = {
    findEnrolledServiceIds: async () =>
      new Set(agents.flatMap((agent) => (agent.status === 'enrolled' ? [agent.subscriptionItemId] : []))),
    findLastReport: async () => agentSamples.at(-1)?.collectedAt ?? null,
  };
  const publisher = { publish: jest.fn() };
  const auditLog = { log: jest.fn() };
  const addressEmails = { send: jest.fn() };
  const jobs = { enqueue: jest.fn() };
  const readCharts = jest.fn(async (_service: object, _range: string, wants?: (type: string, key: string) => boolean) =>
    sources.filter((source) => !wants || wants(source.sourceType, source.sourceKey)),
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
      findAllRunningWithActiveModule: async () => [...items.values()].filter((item) => !item.suspendedAt),
      findByIdsWithSubscription: async (ids: string[]) => ids.flatMap((id) => items.get(id) ?? []),
    } as never,
    { findActiveBySubscriptionId: async () => addons } as never,
    {
      assertAvailable: async () => {
        if (!offered.value) throw new ForbiddenException({ code: 'ADDON_NOT_OFFERED' });
      },
    } as never,
    { findByIdOrThrow: async () => ({ name: 'Plan' }) } as never,
  );
  const events = new AlertEventsService(publisher as never, auditLog as never);
  const emails = new AlertEmailService(
    { findByIdForTenant: async (id: string) => ({ email: `${id}@example.com` }) } as never,
    { getLanguage: async () => 'de' } as never,
    addressEmails as never,
  );
  const counters = new Map<string, { count: number; expiresAt: number }>();
  const limits = new AlertLimitsService(
    {
      take: async (key: string, max: number, periodMs: number, now: Date) => {
        const found = counters.get(key);
        const counter =
          found && found.expiresAt > now.getTime() ? found : { count: 0, expiresAt: now.getTime() + periodMs };

        if (counter.count >= max) return false;

        counters.set(key, { ...counter, count: counter.count + 1 });

        return true;
      },
      deleteExpired: jest.fn(),
    } as never,
    settings,
  );
  const delivery = new AlertDeliveryService(
    channelsRepository as never,
    deliveriesRepository as never,
    incidentsRepository as never,
    emails,
    limits,
    jobs as never,
    settings,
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
    settings,
  );
  const addonModules = { get: (key: string) => modules[key] };
  const providers = { find: () => ({ displayName: 'Hetzner', alertRules: [], hasServerMetrics: true }) };
  const measurements = { readCharts, readMeters: async () => meters };
  const datasets = new AlertDatasetsService(addonModules as never, providers, measurements as never);
  const readings = new AlertReadingsService(addonModules as never, providers, measurements as never);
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
    access,
    channelsService,
    datasets,
    incidentsService,
    events,
    settings,
  );
  const overviewService = new AlertOverviewService(
    presetsRepository as never,
    samplesRepository as never,
    agentsApi,
    access,
    channelsService,
    datasets,
    rulesService,
    settings,
  );
  const presetsService = new AlertPresetsService(
    presetsRepository as never,
    rulesRepository as never,
    access,
    rulesService,
    events,
    settings,
  );
  const evaluator = new AlertEvaluatorService(
    rulesRepository as never,
    access,
    rulesService,
    readings,
    incidentsService,
    {
      onCondition: (listener: typeof conditionListener) => {
        conditionListener = listener;
      },
    } as never,
    settings,
  );
  const hostSamples = new AlertHostSamplesService(
    samplesRepository as never,
    access,
    agentsApi,
    node as never,
    settings,
  );
  const maintenance = new AlertMaintenanceJob(
    incidentsRepository as never,
    deliveriesRepository as never,
    samplesRepository as never,
    delivery,
    limits,
    settings,
  );
  const addon = new AlertManagerAddon(access, channelsRepository as never, rulesRepository as never, rulesService);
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
  const check = async (at = NOW, itemId = 'item-a', takeRemote = () => true): Promise<void> => {
    const context = await access.find(`sub-${itemId}`, itemId);

    if (!context) throw new Error('No service');

    await evaluator.evaluateService(context, at, takeRemote);
  };
  const signal = (state: string, code = 'example.down', itemId = 'item-a'): Promise<void> =>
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
    addressEmails,
    evaluator,
    readCharts,
    http,
    incidents,
    incidentsService,
    items,
    hostSamples,
    maintenance,
    addon,
    incidentsRepository,
    overviewService,
    readings,
    meters,
    modules,
    node,
    offered,
    presetsService,
    publisher,
    jobs,
    rules,
    rulesRepository,
    rulesService,
    samples,
    samplesRepository,
    setCpu,
    signal,
  };
}

export const eventsOf = (publisher: { publish: jest.Mock }, type: string): unknown[][] =>
  publisher.publish.mock.calls.filter(([name]) => name === type);
