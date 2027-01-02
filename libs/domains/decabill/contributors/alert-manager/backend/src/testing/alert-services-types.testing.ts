import type { DeclaredAlertRule, ServiceMetricsSource } from '@forepath/decabill/backend/util-contributor-host';

import type { AlertManagerAddon } from '../contributions/alert-manager.addon';
import type { AlertChannelEntity } from '../entities/alert-channel.entity';
import type { AlertDeliveryEntity } from '../entities/alert-delivery.entity';
import type { AlertHostSampleEntity } from '../entities/alert-host-sample.entity';
import type { AlertIncidentEntity } from '../entities/alert-incident.entity';
import type { AlertPresetAssignmentEntity } from '../entities/alert-preset-assignment.entity';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import type { AlertMaintenanceJob } from '../jobs/alert-maintenance.job';
import type { AlertAccessService } from '../services/alert-access.service';
import type { AlertChannelsService } from '../services/alert-channels.service';
import type { AlertDatasetsService } from '../services/alert-datasets.service';
import type { AlertDeliveryService } from '../services/alert-delivery.service';
import type { AlertEvaluatorService } from '../services/alert-evaluator.service';
import type { AlertHostSamplesService } from '../services/alert-host-samples.service';
import type { AlertIncidentsService } from '../services/alert-incidents.service';
import type { AlertOverviewService } from '../services/alert-overview.service';
import type { AlertPresetsService } from '../services/alert-presets.service';
import type { AlertReadingsService } from '../services/alert-readings.service';
import type { AlertRulesService } from '../services/alert-rules.service';

import type { MemoryTable } from './memory-table.testing';

interface ServiceItem {
  id: string;
  subscriptionId: string;
  provisioningStatus: string;
  providerReference: string;
  displayName: string;
  suspendedAt: Date | null;
  customerCloudAccountId: string | null;
  configSnapshot: { provider: string };
  subscription: { id: string; userId: string; status: string; planId: string; number: string };
}

type FakeRepository = Record<string, (...args: never[]) => unknown>;

/** The services of the add-on with everything around them that a spec can change or look at. */
export interface AlertServices {
  access: AlertAccessService;
  addon: AlertManagerAddon;
  addons: Array<{
    status: string;
    addonId: string;
    addon: { implementationType: string; moduleKey: string; name: string };
  }>;
  addressEmails: { send: jest.Mock };
  agents: Array<{ subscriptionItemId: string; status: string }>;
  agentSamples: Array<{ collectedAt: Date }>;
  assignments: MemoryTable<AlertPresetAssignmentEntity>;
  auditLog: { log: jest.Mock };
  channels: MemoryTable<AlertChannelEntity>;
  channelsRepository: FakeRepository;
  channelsService: AlertChannelsService;
  check(at?: Date, itemId?: string, takeRemote?: () => boolean): Promise<void>;
  counters: Map<string, { count: number; expiresAt: number }>;
  datasets: AlertDatasetsService;
  deliveries: MemoryTable<AlertDeliveryEntity>;
  deliveriesRepository: FakeRepository;
  delivery: AlertDeliveryService;
  evaluator: AlertEvaluatorService;
  hostSamples: AlertHostSamplesService;
  http: { deliver: jest.Mock };
  incidents: MemoryTable<AlertIncidentEntity>;
  incidentsRepository: FakeRepository;
  incidentsService: AlertIncidentsService;
  items: Map<string, ServiceItem>;
  jobs: { enqueue: jest.Mock };
  maintenance: AlertMaintenanceJob;
  meters: unknown[];
  modules: Record<
    string,
    { key: string; displayName: string; alertRules?: DeclaredAlertRule[]; alertDatasets?: unknown }
  >;
  node: { canExecute: jest.Mock; exec: jest.Mock };
  offered: { value: boolean };
  overviewService: AlertOverviewService;
  presetsService: AlertPresetsService;
  publisher: { publish: jest.Mock };
  readCharts: jest.Mock;
  readings: AlertReadingsService;
  rules: MemoryTable<AlertRuleEntity>;
  rulesRepository: FakeRepository;
  rulesService: AlertRulesService;
  samples: AlertHostSampleEntity[];
  samplesRepository: Record<'listInRange', () => Promise<unknown>> &
    Record<'addSample' | 'deleteSamplesBefore', jest.Mock>;
  setCpu(value: number, at?: Date, source?: Partial<ServiceMetricsSource>): void;
  signal(state: string, code?: string, itemId?: string): Promise<void>;
}
