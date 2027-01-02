import { randomUUID } from 'node:crypto';

import {
  EVENTS,
  PLANS,
  SUBSCRIPTIONS,
  SUBSCRIPTION_ADDONS,
  buildDetachedRunStartScript,
  buildDetachedRunStatusScript,
  isDetachedRunStarted,
  parseDetachedRunStatus,
  type EventsApi,
  type PlansApi,
  type ServiceRecord,
  type SubscriptionAddonsApi,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { type SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';

import {
  ANTIVIRUS_MODULE_KEY,
  ANTIVIRUS_RUN_MODULE,
  ANTIVIRUS_SCAN_LIST_LIMIT,
} from '../constants/antivirus.constants';
import { ANTIVIRUS_SETTINGS } from '../constants/antivirus.settings';
import {
  AntivirusScheduleDto,
  AntivirusSettingsDto,
  AntivirusStartScanDto,
  type AntivirusActionResponseDto,
  type AntivirusOverviewDto,
  type AntivirusScanDetailDto,
  type AntivirusScanDto,
  type AntivirusSetupResponseDto,
  type AntivirusSignatureUpdateResponseDto,
} from '../dto/antivirus.dto';
import { AntivirusScansRepository } from '../repositories/antivirus-scans.repository';
import { type AntivirusAccessOptions } from '../types/antivirus-access.types';
import {
  actionResponse,
  normalizeAntivirusScanPaths,
  resolveAntivirusScannerModeSetting,
  sanitizeAntivirusOutput,
  toScanDto,
} from '../utils/antivirus-scans.utils';
import {
  buildAntivirusCancelScanScript,
  buildAntivirusChecksPerDayScript,
  buildAntivirusManualScanCommand,
  buildAntivirusScannerModeScript,
  buildAntivirusScheduleScript,
  buildAntivirusUpdateSignaturesScript,
} from '../utils/antivirus-scripts.utils';

import { AntivirusAccessService } from './antivirus-access.service';
import { AntivirusHostService } from './antivirus-host.service';
import { AntivirusResultsService } from './antivirus-results.service';
import { AntivirusSetupService } from './antivirus-setup.service';

const STATUS_TIMEOUT_MS = 60_000;
const ACTION_TIMEOUT_MS = 120_000;
const SIGNATURE_UPDATE_TIMEOUT_MS = 6 * 60_000;
const LOG_TAIL_BYTES = 8 * 1024;
const DAY_MS = 86_400_000;

/** Status, scans, signatures, schedule and setup of ClamAV on a service. */
@Injectable()
export class AntivirusService {
  private readonly logger = new Logger(AntivirusService.name);

  constructor(
    private readonly access: AntivirusAccessService,
    private readonly results: AntivirusResultsService,
    private readonly scans: AntivirusScansRepository,
    private readonly host: AntivirusHostService,
    private readonly setup: AntivirusSetupService,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(PLANS) private readonly plans: PlansApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(ANTIVIRUS_SETTINGS.token) private readonly settings: SettingsOf<typeof ANTIVIRUS_SETTINGS>,
  ) {}

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusOverviewDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const report = await this.results.readHostReport(ctx.item, false);
    const status = this.results.toStatusDto(ctx.item.id, report);

    await this.results.syncScans(ctx.item, ctx.subscription, report);
    await this.results.persistSummary(ctx.item, report);

    const scans = await this.scans.listByItem(ctx.item.id, ANTIVIRUS_SCAN_LIST_LIMIT);

    return { status, scans: scans.map((scan) => toScanDto(scan)) };
  }

  async getScan(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusScanDetailDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);
    const scan = await this.results.requireScan(ctx.item.id, scanId);
    let logTail: string | null = null;

    if (scan.status === 'running' || scan.status === 'failed') {
      logTail = await this.readLogTail(ctx.item, scan.id);
    }

    return {
      ...toScanDto(scan),
      findings: scan.findings.map((finding) => ({
        id: finding.id,
        path: finding.path,
        signature: finding.signature,
        state: finding.state,
        quarantineId: finding.quarantineId ?? null,
        handledAt: finding.handledAt ?? null,
      })),
      findingsTruncated: scan.findingsTruncated,
      rejectedRecords: scan.rejectedRecords ?? 0,
      logTail,
    };
  }

  async startScan(
    subscriptionId: string,
    itemId: string,
    dto: AntivirusStartScanDto,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusScanDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);
    const paths = dto.target === 'full' ? [] : normalizeAntivirusScanPaths(dto.paths);

    if (dto.target === 'paths' && paths.length === 0 && (dto.paths ?? []).length === 0) {
      throw new BadRequestException('Select at least one path to scan');
    }

    await this.host.assertReachable(ctx.item);

    const running = await this.scans.listRunningByItem(ctx.item.id);

    if (running.length > 0) {
      throw new ConflictException('A scan is already running on this service');
    }

    const scanId = randomUUID();
    const scan = await this.scans.create({
      id: scanId,
      subscriptionId,
      subscriptionItemId: ctx.item.id,
      kind: 'manual',
      paths,
      status: 'running',
      startedAt: new Date(),
      finishedAt: null,
      scannedFiles: null,
      infectedFiles: 0,
      exitCode: null,
      warnings: false,
      findings: [],
      findingsTruncated: false,
      rejectedRecords: 0,
      actorUserId: options.actorUserId ?? options.userId ?? null,
      notifiedAt: null,
    });

    if (!scan) {
      throw new ConflictException('A scan is already running on this service');
    }

    const command = buildAntivirusManualScanCommand(scanId, paths.length > 0 ? paths : ['/']);
    const result = await this.host.run(
      ctx.item,
      buildDetachedRunStartScript({ module: ANTIVIRUS_RUN_MODULE, runId: scanId, script: command }),
      { mode: 'durable', timeoutMs: ACTION_TIMEOUT_MS },
    );

    if (result.code !== 0 || !isDetachedRunStarted(result.stdout)) {
      scan.status = 'failed';
      scan.finishedAt = new Date();
      await this.scans.markFailed(scanId);
      this.logger.warn(`Antivirus scan could not be started on item ${ctx.item.id}: exit ${result.code}`);
      throw new ConflictException('The scan could not be started on the server');
    }

    await this.access.recordAction(ctx, options, { action: 'start', resourceType: 'scan', resourceId: scanId });

    return toScanDto(scan);
  }

  async cancelScan(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);
    const scan = await this.results.requireScan(ctx.item.id, scanId);

    if (scan.status !== 'running') {
      throw new ConflictException('The scan is not running');
    }

    await this.host.assertReachable(ctx.item);
    await this.runChecked(
      ctx.item,
      buildAntivirusCancelScanScript(scan.id, scan.kind),
      'The scan could not be stopped',
    );

    // Atomic: a result that arrived meanwhile wins (the scan had finished anyway).
    await this.scans.claimResult(scan.id, {
      status: 'canceled',
      finishedAt: new Date(),
      exitCode: 143,
      warnings: false,
      infectedFiles: 0,
      scannedFiles: null,
    });
    await this.access.recordAction(ctx, options, { action: 'cancel', resourceType: 'scan', resourceId: scan.id });

    return actionResponse('cancel');
  }

  async updateSignatures(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusSignatureUpdateResponseDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const result = await this.host.run(ctx.item, buildAntivirusUpdateSignaturesScript(), {
      mode: 'durable',
      timeoutMs: SIGNATURE_UPDATE_TIMEOUT_MS,
    });

    if (result.code === 127) {
      throw new ConflictException('ClamAV is not installed on this service');
    }

    await this.access.recordAction(ctx, options, {
      action: 'update',
      resourceType: 'signatures',
      resourceId: ctx.item.id,
    });

    return {
      ok: result.code === 0,
      performedAt: new Date().toISOString(),
      output: sanitizeAntivirusOutput(result.stdout),
    };
  }

  async setSchedule(
    subscriptionId: string,
    itemId: string,
    dto: AntivirusScheduleDto,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);
    const paths = normalizeAntivirusScanPaths(dto.paths);

    await this.host.assertReachable(ctx.item);
    await this.runChecked(
      ctx.item,
      buildAntivirusScheduleScript({ frequency: dto.frequency, time: dto.time, weekday: dto.weekday ?? 1, paths }),
      'The schedule could not be saved on the server',
    );
    await this.access.recordAction(ctx, options, {
      action: 'update',
      resourceType: 'schedule',
      resourceId: ctx.item.id,
    });

    return actionResponse('schedule');
  }

  async updateSettings(
    subscriptionId: string,
    itemId: string,
    dto: AntivirusSettingsDto,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    if (dto.scannerMode === undefined && dto.checksPerDay === undefined) {
      throw new BadRequestException('Nothing to change');
    }

    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    if (dto.scannerMode !== undefined) {
      await this.runChecked(
        ctx.item,
        buildAntivirusScannerModeScript(dto.scannerMode),
        'The scanner mode could not be changed',
      );
      await this.access.recordAction(ctx, options, {
        action: dto.scannerMode,
        resourceType: 'scanner',
        resourceId: ctx.item.id,
      });
    }

    if (dto.checksPerDay !== undefined) {
      await this.runChecked(
        ctx.item,
        buildAntivirusChecksPerDayScript(dto.checksPerDay),
        'The update interval could not be changed',
      );
      await this.access.recordAction(ctx, options, {
        action: 'update',
        resourceType: 'updater',
        resourceId: ctx.item.id,
      });
    }

    return actionResponse('settings');
  }

  async install(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusSetupResponseDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const started = this.setup.startInstall(
      { subscriptionId, subscriptionItemId: ctx.item.id },
      resolveAntivirusScannerModeSetting(ctx.addonRow.addon?.configDefaultValues),
      (error) => this.notifyCollectionFailed(subscriptionId, ctx.item.id, error),
    );

    if (started) {
      await this.access.recordAction(ctx, options, {
        action: 'install',
        resourceType: 'clamav',
        resourceId: ctx.item.id,
      });
    }

    return { started };
  }

  /** Collect job: status, scan results (webhooks / email once per scan), summary and retention of one service. */
  async collectItem(item: ServiceRecord): Promise<void> {
    if (this.setup.runningTask(item.id)) {
      return;
    }

    const subscription = await this.subscriptions.findByIdOrThrow(item.subscriptionId);
    const report = await this.results.readHostReport(item, true);

    await this.results.syncScans(item, subscription, report);
    await this.results.persistSummary(item, report);
  }

  /** Retention of the whole tenant (also scans of services whose add-on or subscription ended). */
  async pruneTenant(): Promise<void> {
    await this.scans.deleteAllOlderThan(new Date(Date.now() - this.settings.scanRetentionDays * DAY_MS));
  }

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Antivirus collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);
      const plan = await this.plans.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((candidate) => candidate.addon?.moduleKey === ANTIVIRUS_MODULE_KEY);

      if (!row?.addon) {
        return;
      }

      this.events.publish(
        'addon.collection_failed',
        {
          subscriptionId,
          itemId,
          addonId: row.addon.id,
          addonKey: row.addon.key,
          addonName: row.addon.name,
          planId: plan.id,
          planName: plan.name,
          errorMessage: 'Unable to collect antivirus information',
        },
        subscription.userId,
      );
    } catch (publishError: unknown) {
      const publishMessage = publishError instanceof Error ? publishError.message : String(publishError);

      this.logger.warn(`Failed to publish antivirus collection failure: ${publishMessage}`);
    }
  }

  private async readLogTail(item: ServiceRecord, scanId: string): Promise<string | null> {
    try {
      if (!(await this.host.canReach(item))) return null;

      const result = await this.host.run(
        item,
        buildDetachedRunStatusScript({ module: ANTIVIRUS_RUN_MODULE, runIds: [scanId], logTailBytes: LOG_TAIL_BYTES }),
        { timeoutMs: STATUS_TIMEOUT_MS },
      );
      const [status] = parseDetachedRunStatus(result.stdout);

      return status ? sanitizeAntivirusOutput(status.logTail) : null;
    } catch {
      return null;
    }
  }

  private async runChecked(item: ServiceRecord, script: string, failure: string): Promise<void> {
    const result = await this.host.run(item, script, { mode: 'durable', timeoutMs: ACTION_TIMEOUT_MS });

    if (result.code === 127) {
      throw new ConflictException('ClamAV is not installed on this service');
    }

    if (result.code !== 0) {
      this.logger.warn(`Antivirus action failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException(failure);
    }
  }
}
