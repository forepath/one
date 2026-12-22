import { createHash, randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type { SubscriptionEntity } from '../../../entities/subscription.entity';
import { antivirusThreatResolveKey } from '../../../notifications/billing-in-app-notification.rules';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { ServicePlansRepository } from '../../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import {
  buildDetachedRunStartScript,
  buildDetachedRunStatusScript,
  isDetachedRunStarted,
  parseDetachedRunStatus,
} from '../../../utils/scripts/host-detached-run.utils';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  ANTIVIRUS_CONFIG_SCANNER_MODE,
  ANTIVIRUS_DAEMON_MIN_MEMORY_KB,
  ANTIVIRUS_MAX_FINDINGS,
  ANTIVIRUS_MAX_SCAN_PATHS,
  ANTIVIRUS_MODULE_KEY,
  ANTIVIRUS_RUN_MODULE,
  ANTIVIRUS_SCAN_LIST_LIMIT,
  ANTIVIRUS_SCAN_PATH_MAX_LENGTH,
  ANTIVIRUS_SCAN_PATH_PATTERN,
  ANTIVIRUS_SCANNER_MODES,
  type AntivirusFindingAction,
  type AntivirusQuarantineAction,
  type AntivirusScannerModeSetting,
  ANTIVIRUS_UUID_PATTERN,
} from '../constants/antivirus.constants';
import type {
  AntivirusActionResponseDto,
  AntivirusOverviewDto,
  AntivirusQuarantineResponseDto,
  AntivirusScanDetailDto,
  AntivirusScanDto,
  AntivirusScheduleDto,
  AntivirusSettingsDto,
  AntivirusSetupResponseDto,
  AntivirusSignatureUpdateResponseDto,
  AntivirusStartScanDto,
  AntivirusStatusDto,
} from '../dto/antivirus.dto';
import type { AntivirusScanEntity, AntivirusScanFinding, AntivirusScanStatus } from '../entities/antivirus-scan.entity';
import { AntivirusScanAlreadyRunningError, AntivirusScansRepository } from '../repositories/antivirus-scans.repository';
import { AntivirusSummariesRepository } from '../repositories/antivirus-summaries.repository';
import {
  ANTIVIRUS_THREATS_RECOVERY,
  ANTIVIRUS_THREATS_RESOLVED_CODE,
  antivirusSignaturesOutdated,
  antivirusStateNotices,
  antivirusStateResolutions,
  type AntivirusNoticeState,
} from '../utils/antivirus-notices.utils';
import {
  type AntivirusHostReport,
  type AntivirusHostScan,
  parseAntivirusFindings,
  parseAntivirusQuarantine,
  parseAntivirusStatus,
} from '../utils/antivirus-parse.utils';
import {
  ANTIVIRUS_FILE_EXIT,
  buildAntivirusCancelScanScript,
  buildAntivirusChecksPerDayScript,
  buildAntivirusCleanupScript,
  buildAntivirusDeleteFileScript,
  buildAntivirusDeleteQuarantinedScript,
  buildAntivirusFindingsScript,
  buildAntivirusManualScanCommand,
  buildAntivirusQuarantineListScript,
  buildAntivirusQuarantineScript,
  buildAntivirusRestoreScript,
  buildAntivirusScannerModeScript,
  buildAntivirusScheduleScript,
  buildAntivirusStatusScript,
  buildAntivirusUpdateSignaturesScript,
} from '../utils/antivirus-scripts.utils';

import { AntivirusHostService } from './antivirus-host.service';
import { AntivirusSetupService } from './antivirus-setup.service';

const STATUS_TIMEOUT_MS = 60_000;
const ACTION_TIMEOUT_MS = 120_000;
/** Quarantine and delete rescan the file first (clamscan loads the signatures when clamd does not run). */
const FILE_ACTION_TIMEOUT_MS = 5 * 60_000;
const SIGNATURE_UPDATE_TIMEOUT_MS = 6 * 60_000;
/** A running scan the host does not list (yet) is given up after this long. */
const MISSING_SCAN_GRACE_MS = 10 * 60_000;
const LOG_TAIL_BYTES = 8 * 1024;
const DEFAULT_SCAN_RETENTION_DAYS = 90;

export interface AntivirusAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  /** Admin user acting on a service (audit). */
  actorUserId?: string;
}

interface AccessContext {
  subscription: SubscriptionEntity;
  item: SubscriptionItemEntity;
  addonRow: SubscriptionAddonEntity;
}

/** Scan retention (days, 1–365, default 90). */
export function antivirusScanRetentionDays(): number {
  const parsed = Number.parseInt(process.env.BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS ?? '', 10);

  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 365) : DEFAULT_SCAN_RETENTION_DAYS;
}

/**
 * Validates and normalizes scan paths: absolute, safe character set, no `.` / `..` segments, at most 16, deduplicated.
 * Returns an empty list for "whole system" (`/` included).
 */
export function normalizeAntivirusScanPaths(paths: readonly string[] | undefined): string[] {
  const result: string[] = [];

  for (const raw of paths ?? []) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';

    if (
      !trimmed ||
      trimmed.length > ANTIVIRUS_SCAN_PATH_MAX_LENGTH ||
      !ANTIVIRUS_SCAN_PATH_PATTERN.test(trimmed) ||
      trimmed.split('/').some((segment) => segment === '.' || segment === '..')
    ) {
      throw new BadRequestException('Scan paths must be absolute paths without . or .. segments');
    }

    const normalized = trimmed.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');

    if (normalized === '/') {
      return [];
    }

    if (!result.includes(normalized)) {
      result.push(normalized);
    }
  }

  if (result.length > ANTIVIRUS_MAX_SCAN_PATHS) {
    throw new BadRequestException(`At most ${ANTIVIRUS_MAX_SCAN_PATHS} scan paths are allowed`);
  }

  return result;
}

/**
 * Scanner mode for an install: the LIVE catalog add-on default (admins set it; order-time snapshots are never read, so
 * customers cannot pick it at order time), else `auto`. The per-service choice from the tab wins once the server has
 * one (the install keeps an existing `/etc/decabill/antivirus/scanner-mode`).
 */
export function resolveAntivirusScannerModeSetting(
  catalogDefaults: Record<string, unknown> | null | undefined,
): AntivirusScannerModeSetting {
  const candidate = catalogDefaults?.[ANTIVIRUS_CONFIG_SCANNER_MODE];
  const value = typeof candidate === 'string' ? candidate.trim().toLowerCase() : '';

  return (ANTIVIRUS_SCANNER_MODES as readonly string[]).includes(value)
    ? (value as AntivirusScannerModeSetting)
    : 'auto';
}

/**
 * Stable finding id (same scan, position and path: same id, whoever stores the findings), in UUID version 4 format
 * so the routes' `ParseUUIDPipe({ version: '4' })` accepts it.
 */
export function antivirusFindingId(scanId: string, index: number, path: string): string {
  const hex = createHash('sha256').update(`${scanId}:${index}:${path}`).digest('hex');
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Client messages of the host file actions (exit codes of {@link ANTIVIRUS_FILE_EXIT}). */
const FILE_ACTION_ERRORS: Record<number, string> = {
  [ANTIVIRUS_FILE_EXIT.exists]: 'A file already exists at the original path',
  [ANTIVIRUS_FILE_EXIT.noParent]: 'The original folder no longer exists',
  [ANTIVIRUS_FILE_EXIT.unsafe]:
    'The path contains a symbolic link, is not a regular file or its folder belongs to another user: handle it on the server directly',
  [ANTIVIRUS_FILE_EXIT.changed]: 'The file changed since the scan: scan again first',
  [ANTIVIRUS_FILE_EXIT.notInfected]: 'The scanner no longer reports this file: scan again first',
  [ANTIVIRUS_FILE_EXIT.protected]: 'Files in system folders cannot be deleted or restored from Decabill',
};

/** Result status of a finished host scan (clamscan / clamdscan: 0 clean, 1 infected, 2 errors). */
export function resolveAntivirusScanStatus(scan: Pick<AntivirusHostScan, 'state' | 'exitCode' | 'infectedFiles'>): {
  status: AntivirusScanStatus;
  warnings: boolean;
} {
  if (scan.state !== 'exited') {
    return { status: 'failed', warnings: false };
  }

  if (scan.exitCode === 0 || scan.exitCode === 1) {
    return { status: 'completed', warnings: false };
  }

  if (scan.exitCode === 143) {
    return { status: 'canceled', warnings: false };
  }

  // Errors (unreadable files) after a complete run: the summary was printed.
  if (scan.exitCode === 2 && scan.infectedFiles !== null) {
    return { status: 'completed', warnings: true };
  }

  return { status: 'failed', warnings: false };
}

@Injectable()
export class AntivirusService {
  private readonly logger = new Logger(AntivirusService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly scansRepository: AntivirusScansRepository,
    private readonly summariesRepository: AntivirusSummariesRepository,
    private readonly host: AntivirusHostService,
    private readonly setup: AntivirusSetupService,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

  // ---- Overview and scans ----

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusOverviewDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const report = await this.readHostReport(ctx.item, false);
    const status = this.toStatusDto(ctx.item.id, report);

    await this.syncScans(ctx.item, ctx.subscription, report);
    await this.persistSummary(ctx.item, report);

    const scans = await this.scansRepository.listByItem(ctx.item.id, ANTIVIRUS_SCAN_LIST_LIMIT);

    return { status, scans: scans.map((scan) => toScanDto(scan)) };
  }

  async getScan(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusScanDetailDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);
    const scan = await this.requireScan(ctx.item.id, scanId);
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
    const ctx = await this.assertAccess(subscriptionId, itemId, options);
    const paths = dto.target === 'full' ? [] : normalizeAntivirusScanPaths(dto.paths);

    if (dto.target === 'paths' && paths.length === 0 && (dto.paths ?? []).length === 0) {
      throw new BadRequestException('Select at least one path to scan');
    }

    await this.host.assertReachable(ctx.item);

    const running = await this.scansRepository.findRunningByItem(ctx.item.id);

    if (running.length > 0) {
      throw new ConflictException('A scan is already running on this service');
    }

    const scanId = randomUUID();
    const scan = await this.createScanRow({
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
      await this.scansRepository.markFailed(scanId);
      this.logger.warn(`Antivirus scan could not be started on item ${ctx.item.id}: exit ${result.code}`);
      throw new ConflictException('The scan could not be started on the server');
    }

    await this.recordAction(ctx, options, { action: 'start', resourceType: 'scan', resourceId: scanId });

    return toScanDto(scan);
  }

  async cancelScan(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);
    const scan = await this.requireScan(ctx.item.id, scanId);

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
    await this.scansRepository.claimResult(scan.id, {
      status: 'canceled',
      finishedAt: new Date(),
      exitCode: 143,
      warnings: false,
      infectedFiles: 0,
      scannedFiles: null,
    });
    await this.recordAction(ctx, options, { action: 'cancel', resourceType: 'scan', resourceId: scan.id });

    return actionResponse('cancel');
  }

  async handleFinding(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    findingId: string,
    action: AntivirusFindingAction,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);
    const scan = await this.requireScan(ctx.item.id, scanId);
    const index = scan.findings.findIndex((candidate) => candidate.id === findingId);
    const finding = index >= 0 ? scan.findings[index] : undefined;

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    if (finding.state !== 'detected') {
      throw new ConflictException('The finding was already handled');
    }

    // No identity: the path was not a canonical regular file after the scan (symlink in the path, forged record).
    if (!finding.identity || hasControlCharacters(finding.path)) {
      throw new ConflictException(FILE_ACTION_ERRORS[ANTIVIRUS_FILE_EXIT.unsafe]);
    }

    await this.host.assertReachable(ctx.item);

    const entryId = action === 'quarantine' ? randomUUID() : null;
    const script =
      action === 'quarantine'
        ? buildAntivirusQuarantineScript({
            entryId: entryId as string,
            path: finding.path,
            signature: finding.signature,
            identity: finding.identity,
          })
        : buildAntivirusDeleteFileScript({ path: finding.path, identity: finding.identity });
    const result = await this.host.run(ctx.item, script, { mode: 'durable', timeoutMs: FILE_ACTION_TIMEOUT_MS });

    if (result.code === ANTIVIRUS_FILE_EXIT.missing) {
      await this.scansRepository.updateFinding(scan.id, index, {
        ...finding,
        state: 'missing',
        handledAt: new Date().toISOString(),
      });
      await this.resolveThreatsIfClear(ctx.item);
      throw new ConflictException('The file no longer exists on the server');
    }

    if (result.code !== 0) {
      this.logger.warn(`Antivirus ${action} refused on item ${ctx.item.id}: exit ${result.code}`);
      throw new ConflictException(
        FILE_ACTION_ERRORS[result.code ?? -1] ??
          (action === 'quarantine' ? 'The file could not be quarantined' : 'The file could not be deleted'),
      );
    }

    await this.scansRepository.updateFinding(scan.id, index, {
      ...finding,
      state: action === 'quarantine' ? 'quarantined' : 'deleted',
      quarantineId: entryId,
      handledAt: new Date().toISOString(),
    });
    await this.recordAction(ctx, options, { action, resourceType: 'finding', resourceId: finding.id });
    await this.resolveThreatsIfClear(ctx.item);

    return actionResponse(action);
  }

  async listQuarantine(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusQuarantineResponseDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const result = await this.host.run(ctx.item, buildAntivirusQuarantineListScript(), {
      timeoutMs: STATUS_TIMEOUT_MS,
    });

    if (result.code !== 0) {
      throw new ConflictException('The quarantine could not be read');
    }

    return { entries: parseAntivirusQuarantine(result.stdout) };
  }

  async handleQuarantineEntry(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    action: AntivirusQuarantineAction,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    if (!ANTIVIRUS_UUID_PATTERN.test(entryId)) {
      throw new BadRequestException('Invalid quarantine entry id');
    }

    const ctx = await this.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const script =
      action === 'restore' ? buildAntivirusRestoreScript(entryId) : buildAntivirusDeleteQuarantinedScript(entryId);
    const result = await this.host.run(ctx.item, script, { mode: 'durable', timeoutMs: ACTION_TIMEOUT_MS });

    if (result.code === ANTIVIRUS_FILE_EXIT.missing) {
      throw new NotFoundException('Quarantine entry not found');
    }

    if (result.code !== 0 && FILE_ACTION_ERRORS[result.code ?? -1]) {
      throw new ConflictException(FILE_ACTION_ERRORS[result.code ?? -1]);
    }

    if (result.code !== 0) {
      throw new ConflictException(
        action === 'restore' ? 'The file could not be restored' : 'The file could not be deleted',
      );
    }

    await this.updateFindingsOfQuarantineEntry(ctx.item.id, entryId, action);
    await this.recordAction(ctx, options, { action, resourceType: 'quarantine', resourceId: entryId });
    await this.resolveThreatsIfClear(ctx.item);

    return actionResponse(action);
  }

  // ---- Signatures, schedule, settings ----

  async updateSignatures(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusSignatureUpdateResponseDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const result = await this.host.run(ctx.item, buildAntivirusUpdateSignaturesScript(), {
      mode: 'durable',
      timeoutMs: SIGNATURE_UPDATE_TIMEOUT_MS,
    });

    if (result.code === 127) {
      throw new ConflictException('ClamAV is not installed on this service');
    }

    await this.recordAction(ctx, options, { action: 'update', resourceType: 'signatures', resourceId: ctx.item.id });

    return {
      ok: result.code === 0,
      performedAt: new Date().toISOString(),
      output: sanitizeOutput(result.stdout),
    };
  }

  async setSchedule(
    subscriptionId: string,
    itemId: string,
    dto: AntivirusScheduleDto,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);
    const paths = normalizeAntivirusScanPaths(dto.paths);

    await this.host.assertReachable(ctx.item);
    await this.runChecked(
      ctx.item,
      buildAntivirusScheduleScript({ frequency: dto.frequency, time: dto.time, weekday: dto.weekday ?? 1, paths }),
      'The schedule could not be saved on the server',
    );
    await this.recordAction(ctx, options, { action: 'update', resourceType: 'schedule', resourceId: ctx.item.id });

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

    const ctx = await this.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    if (dto.scannerMode !== undefined) {
      await this.runChecked(
        ctx.item,
        buildAntivirusScannerModeScript(dto.scannerMode),
        'The scanner mode could not be changed',
      );
      await this.recordAction(ctx, options, {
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
      await this.recordAction(ctx, options, { action: 'update', resourceType: 'updater', resourceId: ctx.item.id });
    }

    return actionResponse('settings');
  }

  // ---- Install (removal only when the add-on leaves the service, see the module teardown) ----

  async install(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusSetupResponseDto> {
    const ctx = await this.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const started = this.setup.startInstall(
      { subscriptionId, subscriptionItemId: ctx.item.id },
      resolveAntivirusScannerModeSetting(ctx.addonRow.addon?.configDefaultValues),
      (error) => this.notifyCollectionFailed(subscriptionId, ctx.item.id, error),
    );

    if (started) {
      await this.recordAction(ctx, options, { action: 'install', resourceType: 'clamav', resourceId: ctx.item.id });
    }

    return { started };
  }

  // ---- Collection (job) ----

  /** Collect job: status, scan results (webhooks / email once per scan), summary and retention of one service. */
  async collectItem(item: SubscriptionItemEntity): Promise<void> {
    if (this.setup.runningTask(item.id)) {
      return;
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(item.subscriptionId);
    const report = await this.readHostReport(item, true);

    await this.syncScans(item, subscription, report);
    await this.persistSummary(item, report);
  }

  /** Retention of the whole tenant (also scans of services whose add-on or subscription ended). */
  async pruneTenant(): Promise<void> {
    await this.scansRepository.deleteAllOlderThan(new Date(Date.now() - antivirusScanRetentionDays() * 86_400_000));
  }

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Antivirus collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
      const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((candidate) => candidate.addon?.moduleKey === ANTIVIRUS_MODULE_KEY);

      if (!row?.addon) {
        return;
      }

      this.billingNotificationPublisher.publish(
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

  // ---- Internals ----

  private async readHostReport(item: SubscriptionItemEntity, withCleanup: boolean): Promise<AntivirusHostReport> {
    const script = withCleanup
      ? `${buildAntivirusStatusScript()}\n${buildAntivirusCleanupScript(antivirusScanRetentionDays())}`
      : buildAntivirusStatusScript();
    const result = await this.host.run(item, script, { timeoutMs: STATUS_TIMEOUT_MS });

    if (result.code !== 0 || !(result.stdout ?? '').includes('@@status')) {
      this.logger.warn(`Antivirus status failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException('Antivirus status is not available');
    }

    return parseAntivirusStatus(result.stdout);
  }

  private toStatusDto(itemId: string, report: AntivirusHostReport): AntivirusStatusDto {
    const { status } = report;
    const counts = status.databases.map((db) => db.signatures).filter((count): count is number => count !== null);
    const updated = status.databases
      .map((db) => db.updatedAt)
      .filter((value): value is string => !!value)
      .sort()
      .pop();

    return {
      installed: status.installed,
      installing: this.setup.runningTask(itemId) !== null,
      engineVersion: status.engineVersion,
      databases: status.databases,
      signatureCount: counts.length > 0 ? counts.reduce((sum, count) => sum + count, 0) : null,
      signaturesUpdatedAt: updated ?? null,
      daemon: { unit: status.daemonUnit, active: status.daemonActive },
      updater: { unit: status.updaterUnit, active: status.updaterActive, checksPerDay: status.checksPerDay },
      scannerMode: status.scannerMode,
      memoryTotalBytes: status.memoryTotalBytes,
      daemonRecommended:
        status.memoryTotalBytes !== null && status.memoryTotalBytes >= ANTIVIRUS_DAEMON_MIN_MEMORY_KB * 1024,
      schedule: status.schedule,
      quarantineCount: status.quarantineCount,
      collectedAt: new Date().toISOString(),
    };
  }

  private async persistSummary(item: SubscriptionItemEntity, report: AntivirusHostReport): Promise<void> {
    const daily = report.status.databases.find((db) => db.name === 'daily');
    const previous = await this.summariesRepository.findByItemId(item.id);
    const collectedAt = new Date();
    const signaturesUpdatedAt = daily?.updatedAt ? new Date(daily.updatedAt) : null;
    const daemonExpected = report.status.scannerMode === 'daemon';

    await this.summariesRepository.upsert({
      itemId: item.id,
      subscriptionId: item.subscriptionId,
      daemonExpected,
      installed: report.status.installed,
      engineVersion: report.status.engineVersion,
      signatureVersion: daily?.version ?? null,
      signaturesUpdatedAt,
      daemonActive: report.status.daemonActive,
      quarantineCount: report.status.quarantineCount,
      lastCollectedAt: collectedAt,
    });

    // `addon.notice` on state transitions only (scanner stopped in daemon mode, signatures became outdated), and their
    // resolutions on the way back (scanner running again, signatures fresh again).
    const before: AntivirusNoticeState | null = previous
      ? {
          installed: previous.installed,
          daemonActive: previous.daemonActive,
          signaturesUpdatedAt: previous.signaturesUpdatedAt,
          collectedAt: new Date(previous.lastCollectedAt),
          daemonExpected: previous.daemonExpected,
        }
      : null;
    const after: AntivirusNoticeState = {
      installed: report.status.installed,
      daemonActive: report.status.daemonActive,
      signaturesUpdatedAt,
      collectedAt,
      daemonExpected,
    };
    const notify = this.notificationSink?.forModule(ANTIVIRUS_MODULE_KEY, {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
    });

    for (const notice of antivirusStateNotices(before, after, { daemonExpected })) {
      notify?.(notice);
    }

    for (const resolution of antivirusStateResolutions(before, after, { daemonExpected })) {
      notify?.resolve?.(resolution);
    }

    // The action center derives "scanner down" / "signatures outdated" from the summary: refresh on changes only.
    if (!before || antivirusToDoState(before) !== antivirusToDoState(after)) {
      this.notificationSink?.signalStateChange();
    }
  }

  /**
   * Brings the scan rows in line with the host: scheduled scans become rows, finished scans get their result and
   * findings (webhooks / email exactly once), scans the host lost are failed.
   */
  private async syncScans(
    item: SubscriptionItemEntity,
    subscription: SubscriptionEntity,
    report: AntivirusHostReport,
  ): Promise<void> {
    const retentionStart = Date.now() - antivirusScanRetentionDays() * 86_400_000;
    const hostById = new Map(report.scans.map((scan) => [scan.id, scan]));

    for (const hostScan of report.scans) {
      if (hostScan.startedAt && hostScan.startedAt.getTime() < retentionStart) {
        continue;
      }

      let row = await this.scansRepository.findById(item.id, hostScan.id);

      if (!row) {
        if (await this.scansRepository.findAnyById(hostScan.id)) {
          continue;
        }

        row = await this.createScanRow({
          id: hostScan.id,
          subscriptionId: item.subscriptionId,
          subscriptionItemId: item.id,
          kind: hostScan.kind,
          paths: [],
          status: 'running',
          startedAt: hostScan.startedAt ?? new Date(),
          finishedAt: null,
          scannedFiles: null,
          infectedFiles: 0,
          exitCode: null,
          warnings: false,
          findings: [],
          findingsTruncated: false,
          rejectedRecords: 0,
          actorUserId: null,
          notifiedAt: null,
        });

        // Another running scan row exists (the host runs one scan at a time): adopted on a later read.
        if (!row) continue;
      }

      if (row.status === 'running' && hostScan.state !== 'running') {
        await this.finalizeScan(item, subscription, row, hostScan);
      }
    }

    for (const row of await this.scansRepository.findRunningByItem(item.id)) {
      if (!hostById.has(row.id) && Date.now() - row.startedAt.getTime() > MISSING_SCAN_GRACE_MS) {
        await this.finalizeScan(item, subscription, row, {
          id: row.id,
          kind: row.kind,
          startedAt: row.startedAt,
          state: 'lost',
          exitCode: null,
          infectedFiles: null,
          scannedFiles: null,
        });
      }
    }
  }

  private async finalizeScan(
    item: SubscriptionItemEntity,
    subscription: SubscriptionEntity,
    row: AntivirusScanEntity,
    hostScan: AntivirusHostScan,
  ): Promise<void> {
    const { status, warnings } = resolveAntivirusScanStatus(hostScan);
    const finishedAt = new Date();
    // Atomic claim: the collect job and a console poll can see the same finished scan; only the winner goes on.
    const won = await this.scansRepository.claimResult(row.id, {
      status,
      finishedAt,
      exitCode: hostScan.exitCode,
      warnings,
      infectedFiles: hostScan.infectedFiles ?? 0,
      scannedFiles: hostScan.scannedFiles,
    });

    if (!won) {
      return;
    }

    // Interrupted scans may still have partial findings: they are read as well.
    const parsed = await this.readFindings(item, row.id);
    const total = Math.max(hostScan.infectedFiles ?? 0, parsed.total);
    // Rejected records (untrusted, e.g. a file name with a line break) are counted apart, not as truncation.
    const findingsTruncated = total - parsed.rejected > parsed.findings.length;

    await this.scansRepository.saveFindings(row.id, {
      findings: parsed.findings,
      findingsTruncated,
      rejectedRecords: parsed.rejected,
      infectedFiles: total,
    });
    Object.assign(row, {
      status,
      warnings,
      exitCode: hostScan.exitCode,
      finishedAt,
      infectedFiles: total,
      scannedFiles: hostScan.scannedFiles,
      findings: parsed.findings,
      findingsTruncated,
      rejectedRecords: parsed.rejected,
    });

    if (status === 'completed') {
      await this.summariesRepository.recordScanResult(item.id, finishedAt, total);
    }

    if (status === 'canceled' || !(await this.scansRepository.claimNotification(row.id))) {
      return;
    }

    await this.publishScanResult(item, subscription, row);

    // A clean scan can end the threat condition (a later full scan supersedes earlier findings). Scans that found
    // something never do: their findings may not be readable (yet).
    if (status === 'completed' && total === 0) {
      await this.resolveThreatsIfClear(item);
    }
  }

  /**
   * Ends the threat condition of a service once no open findings remain (see `AntivirusScansRepository.hasOpenFindings`): the stored
   * `antivirus_threat.detected` notifications turn resolved, with a recovery notice. Best effort.
   */
  private async resolveThreatsIfClear(item: SubscriptionItemEntity): Promise<void> {
    if (!this.notificationSink) {
      return;
    }

    try {
      if (await this.scansRepository.hasOpenFindings(item.id)) {
        return;
      }

      await this.notificationSink.resolveServiceCondition(ANTIVIRUS_MODULE_KEY, antivirusThreatResolveKey(item.id), {
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        recoveryCode: ANTIVIRUS_THREATS_RESOLVED_CODE,
        recovery: ANTIVIRUS_THREATS_RECOVERY,
      });
      this.notificationSink.signalStateChange();
    } catch (error: unknown) {
      this.logger.warn(
        `Antivirus threat resolution failed for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async readFindings(
    item: SubscriptionItemEntity,
    scanId: string,
  ): Promise<{ findings: AntivirusScanFinding[]; total: number; rejected: number }> {
    try {
      const result = await this.host.run(item, buildAntivirusFindingsScript(scanId), { timeoutMs: STATUS_TIMEOUT_MS });

      // Exit 3: the scan left no log on the host.
      if (result.code !== 0) {
        return { findings: [], total: 0, rejected: 0 };
      }

      const parsed = parseAntivirusFindings(result.stdout);

      if (parsed.rejected > 0) {
        this.logger.warn(`Antivirus scan ${scanId}: ${parsed.rejected} malformed finding record(s) ignored`);
      }

      return {
        findings: parsed.findings.slice(0, ANTIVIRUS_MAX_FINDINGS).map((finding, index) => ({
          id: antivirusFindingId(scanId, index, finding.path),
          path: finding.path,
          signature: finding.signature,
          state: 'detected' as const,
          quarantineId: null,
          handledAt: null,
          identity: finding.identity,
        })),
        total: parsed.total,
        rejected: parsed.rejected,
      };
    } catch (error: unknown) {
      this.logger.warn(
        `Antivirus findings of scan ${scanId} unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );

      return { findings: [], total: 0, rejected: 0 };
    }
  }

  private async publishScanResult(
    item: SubscriptionItemEntity,
    subscription: SubscriptionEntity,
    scan: AntivirusScanEntity,
  ): Promise<void> {
    try {
      const addonKey = await this.resolveAddonKey(subscription.id);
      const event = {
        subscriptionId: subscription.id,
        itemId: item.id,
        addonKey,
        moduleKey: ANTIVIRUS_MODULE_KEY,
        scanId: scan.id,
        kind: scan.kind,
        status: scan.status,
        infectedFiles: scan.infectedFiles,
        scannedFiles: scan.scannedFiles,
      };

      this.billingNotificationPublisher.publish(
        scan.status === 'completed' ? 'antivirus_scan.completed' : 'antivirus_scan.failed',
        event,
        subscription.userId,
      );

      if (scan.infectedFiles > 0) {
        this.billingNotificationPublisher.publish(
          'antivirus_threat.detected',
          {
            subscriptionId: subscription.id,
            itemId: item.id,
            addonKey,
            moduleKey: ANTIVIRUS_MODULE_KEY,
            scanId: scan.id,
            kind: scan.kind,
            infectedFiles: scan.infectedFiles,
          },
          subscription.userId,
        );

        const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);

        await this.billingEmailPublisher.publishAntivirusThreatDetected(subscription, plan.name, {
          serviceName: item.hostname?.trim() || subscription.number || plan.name,
          threatCount: scan.infectedFiles,
        });
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Antivirus scan result notification failed for scan ${scan.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async resolveAddonKey(subscriptionId: string): Promise<string> {
    const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);

    return rows.find((row) => row.addon?.moduleKey === ANTIVIRUS_MODULE_KEY)?.addon?.key ?? ANTIVIRUS_MODULE_KEY;
  }

  private async readLogTail(item: SubscriptionItemEntity, scanId: string): Promise<string | null> {
    try {
      if (!(await this.host.canReach(item))) return null;

      const result = await this.host.run(
        item,
        buildDetachedRunStatusScript({ module: ANTIVIRUS_RUN_MODULE, runIds: [scanId], logTailBytes: LOG_TAIL_BYTES }),
        { timeoutMs: STATUS_TIMEOUT_MS },
      );
      const [status] = parseDetachedRunStatus(result.stdout);

      return status ? sanitizeOutput(status.logTail) : null;
    } catch {
      return null;
    }
  }

  private async updateFindingsOfQuarantineEntry(
    itemId: string,
    entryId: string,
    action: AntivirusQuarantineAction,
  ): Promise<void> {
    for (const scan of await this.scansRepository.listByItem(itemId, 200)) {
      const index = scan.findings.findIndex((candidate) => candidate.quarantineId === entryId);

      if (index < 0) continue;

      const finding = scan.findings[index];

      // A restored file is a new file on the server (new inode): it can only be handled after the next scan.
      await this.scansRepository.updateFinding(scan.id, index, {
        ...finding,
        state: action === 'restore' ? 'detected' : 'deleted',
        quarantineId: action === 'restore' ? null : entryId,
        identity: action === 'restore' ? null : (finding.identity ?? null),
        handledAt: new Date().toISOString(),
      });

      return;
    }
  }

  /** Inserts a scan row; null when the service already has a running scan (atomic, partial unique index). */
  private async createScanRow(
    input: Parameters<AntivirusScansRepository['create']>[0],
  ): Promise<AntivirusScanEntity | null> {
    try {
      return await this.scansRepository.create(input);
    } catch (error: unknown) {
      if (error instanceof AntivirusScanAlreadyRunningError) {
        return null;
      }

      throw error;
    }
  }

  private async runChecked(item: SubscriptionItemEntity, script: string, failure: string): Promise<void> {
    const result = await this.host.run(item, script, { mode: 'durable', timeoutMs: ACTION_TIMEOUT_MS });

    if (result.code === 127) {
      throw new ConflictException('ClamAV is not installed on this service');
    }

    if (result.code !== 0) {
      this.logger.warn(`Antivirus action failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException(failure);
    }
  }

  private async requireScan(itemId: string, scanId: string): Promise<AntivirusScanEntity> {
    if (!ANTIVIRUS_UUID_PATTERN.test(scanId)) {
      throw new BadRequestException('Invalid scan id');
    }

    const scan = await this.scansRepository.findById(itemId, scanId);

    if (!scan) {
      throw new NotFoundException('Scan not found');
    }

    return scan;
  }

  /** Audit entry `antivirus.<resourceType>.<action>` plus the `addon.action_performed` webhook (ids only). */
  private async recordAction(
    ctx: AccessContext,
    options: AntivirusAccessOptions,
    target: { action: string; resourceType: string; resourceId: string },
  ): Promise<void> {
    const event = {
      subscriptionId: ctx.subscription.id,
      itemId: ctx.item.id,
      addonKey: ctx.addonRow.addon?.key ?? ANTIVIRUS_MODULE_KEY,
      moduleKey: ANTIVIRUS_MODULE_KEY,
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
    };

    await this.auditLog.log({
      process: `antivirus.${target.resourceType}.${target.action}`,
      level: 'info',
      message: `Antivirus: ${target.action} ${target.resourceType} ${target.resourceId}`,
      userId: ctx.subscription.userId,
      correlationId: `antivirus:${ctx.item.id}`,
      context: { ...event, actorUserId: options.actorUserId ?? options.userId ?? null, asAdmin: !!options.asAdmin },
    });
    this.billingNotificationPublisher.publish('addon.action_performed', event, ctx.subscription.userId);
  }

  /**
   * Same checks as the Container Manager: owner (others get 404), live subscription, an active Antivirus module row,
   * an active provisioned item; suspended services are closed to customers (admins keep access).
   */
  private async assertAccess(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AccessContext> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(ANTIVIRUS_MODULE_KEY)) {
      throw new BadRequestException('Antivirus module is not registered');
    }

    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const addonRow = activeAddons.find(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === ANTIVIRUS_MODULE_KEY,
    );

    if (!addonRow) {
      throw new NotFoundException('Antivirus is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, item, addonRow };
  }
}

function hasControlCharacters(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001f\u007f]/.test(value);
}

function toScanDto(scan: AntivirusScanEntity): AntivirusScanDto {
  return {
    id: scan.id,
    kind: scan.kind,
    paths: scan.paths ?? [],
    status: scan.status,
    startedAt: scan.startedAt.toISOString(),
    finishedAt: scan.finishedAt ? scan.finishedAt.toISOString() : null,
    scannedFiles: scan.scannedFiles,
    infectedFiles: scan.infectedFiles,
    warnings: scan.warnings,
  };
}

function actionResponse(action: string): AntivirusActionResponseDto {
  return { ok: true, action, performedAt: new Date().toISOString() };
}

/** Output shown in the console: CR normalized, control characters removed, capped. */
function sanitizeOutput(raw: string | undefined): string {
  return (
    (raw ?? '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
      .slice(-16_000)
  );
}

/** Fingerprint of the summary fields the action center reads (scanner down, signatures outdated). */
function antivirusToDoState(state: AntivirusNoticeState): string {
  const scannerDown = state.installed && state.daemonExpected === true && !state.daemonActive;

  return `${scannerDown}:${antivirusSignaturesOutdated(state)}`;
}
