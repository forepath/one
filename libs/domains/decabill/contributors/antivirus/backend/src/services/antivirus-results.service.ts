import {
  EVENTS,
  NOTICES,
  PLANS,
  SUBSCRIPTION_ADDONS,
  type EventsApi,
  type NoticesApi,
  type PlansApi,
  type ServiceRecord,
  type SubscriptionAddonsApi,
  type SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { type SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { ANTIVIRUS_THREATS_RECOVERY, ANTIVIRUS_THREATS_RESOLVED_CODE } from '../constants/antivirus-notices.constants';
import {
  ANTIVIRUS_DAEMON_MIN_MEMORY_KB,
  ANTIVIRUS_MAX_FINDINGS,
  ANTIVIRUS_MODULE_KEY,
  ANTIVIRUS_UUID_PATTERN,
} from '../constants/antivirus.constants';
import { ANTIVIRUS_SETTINGS } from '../constants/antivirus.settings';
import { type AntivirusStatusDto } from '../dto/antivirus.dto';
import { AntivirusScanEntity } from '../entities/antivirus-scan.entity';
import { antivirusThreatKey } from '../events/antivirus.events';
import { AntivirusScansRepository } from '../repositories/antivirus-scans.repository';
import { AntivirusSummariesRepository } from '../repositories/antivirus-summaries.repository';
import type { AntivirusScanFinding } from '../types/antivirus-scan.types';
import {
  antivirusStateNotices,
  antivirusStateResolutions,
  antivirusToDoState,
  type AntivirusNoticeState,
} from '../utils/antivirus-notices.utils';
import {
  parseAntivirusFindings,
  parseAntivirusStatus,
  type AntivirusHostReport,
  type AntivirusHostScan,
} from '../utils/antivirus-parse.utils';
import { antivirusFindingId, resolveAntivirusScanStatus } from '../utils/antivirus-scans.utils';
import {
  buildAntivirusCleanupScript,
  buildAntivirusFindingsScript,
  buildAntivirusStatusScript,
} from '../utils/antivirus-scripts.utils';

import { AntivirusHostService } from './antivirus-host.service';
import { AntivirusSetupService } from './antivirus-setup.service';

const STATUS_TIMEOUT_MS = 60_000;
/** A running scan the host does not list (yet) is given up after this long. */
const MISSING_SCAN_GRACE_MS = 10 * 60_000;

/** Reads the state and the finished scans of a server, stores them and reports what changed. */
@Injectable()
export class AntivirusResultsService {
  private readonly logger = new Logger(AntivirusResultsService.name);

  constructor(
    private readonly scans: AntivirusScansRepository,
    private readonly summaries: AntivirusSummariesRepository,
    private readonly host: AntivirusHostService,
    private readonly setup: AntivirusSetupService,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(PLANS) private readonly plans: PlansApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(NOTICES) private readonly notices: NoticesApi,
    @Inject(ANTIVIRUS_SETTINGS.token) private readonly settings: SettingsOf<typeof ANTIVIRUS_SETTINGS>,
  ) {}

  async readHostReport(item: ServiceRecord, withCleanup: boolean): Promise<AntivirusHostReport> {
    const script = withCleanup
      ? `${buildAntivirusStatusScript()}\n${buildAntivirusCleanupScript(this.settings.scanRetentionDays)}`
      : buildAntivirusStatusScript();
    const result = await this.host.run(item, script, { timeoutMs: STATUS_TIMEOUT_MS });

    if (result.code !== 0 || !(result.stdout ?? '').includes('@@status')) {
      this.logger.warn(`Antivirus status failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException('Antivirus status is not available');
    }

    return parseAntivirusStatus(result.stdout);
  }

  toStatusDto(itemId: string, report: AntivirusHostReport): AntivirusStatusDto {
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

  async persistSummary(item: ServiceRecord, report: AntivirusHostReport): Promise<void> {
    const daily = report.status.databases.find((db) => db.name === 'daily');
    const previous = await this.summaries.findByItemId(item.id);
    const collectedAt = new Date();
    const signaturesUpdatedAt = daily?.updatedAt ? new Date(daily.updatedAt) : null;
    const daemonExpected = report.status.scannerMode === 'daemon';

    await this.summaries.upsert({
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
    const notify = this.notices.forModule(ANTIVIRUS_MODULE_KEY, {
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
      this.notices.signalStateChange();
    }
  }

  /**
   * Brings the scan rows in line with the host: scheduled scans become rows, finished scans get their result and
   * findings (webhooks / email exactly once), scans the host lost are failed.
   */
  async syncScans(item: ServiceRecord, subscription: SubscriptionRecord, report: AntivirusHostReport): Promise<void> {
    const retentionStart = Date.now() - this.settings.scanRetentionDays * 86_400_000;
    const hostById = new Map(report.scans.map((scan) => [scan.id, scan]));

    for (const hostScan of report.scans) {
      if (hostScan.startedAt && hostScan.startedAt.getTime() < retentionStart) {
        continue;
      }

      let row = await this.scans.findById(item.id, hostScan.id);

      if (!row) {
        if (await this.scans.findAnyById(hostScan.id)) {
          continue;
        }

        row = await this.scans.create({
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

    for (const row of await this.scans.listRunningByItem(item.id)) {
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

  /**
   * Ends the threat condition of a service once no open findings remain (see `AntivirusScansRepository.hasOpenFindings`): the stored
   * `antivirus_threat.detected` notifications turn resolved, with a recovery notice. Best effort.
   */
  async resolveThreatsIfClear(item: ServiceRecord): Promise<void> {
    try {
      if (await this.scans.hasOpenFindings(item.id)) {
        return;
      }

      await this.notices.resolveServiceCondition(ANTIVIRUS_MODULE_KEY, antivirusThreatKey({ itemId: item.id }) ?? '', {
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        recoveryCode: ANTIVIRUS_THREATS_RESOLVED_CODE,
        recovery: ANTIVIRUS_THREATS_RECOVERY,
      });
      this.notices.signalStateChange();
    } catch (error: unknown) {
      this.logger.warn(
        `Antivirus threat resolution failed for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Inserts a scan row; null when the service already has a running scan (atomic, partial unique index). */
  async requireScan(itemId: string, scanId: string): Promise<AntivirusScanEntity> {
    if (!ANTIVIRUS_UUID_PATTERN.test(scanId)) {
      throw new BadRequestException('Invalid scan id');
    }

    const scan = await this.scans.findById(itemId, scanId);

    if (!scan) {
      throw new NotFoundException('Scan not found');
    }

    return scan;
  }

  private async finalizeScan(
    item: ServiceRecord,
    subscription: SubscriptionRecord,
    row: AntivirusScanEntity,
    hostScan: AntivirusHostScan,
  ): Promise<void> {
    const { status, warnings } = resolveAntivirusScanStatus(hostScan);
    const finishedAt = new Date();
    // Atomic claim: the collect job and a console poll can see the same finished scan; only the winner goes on.
    const won = await this.scans.claimResult(row.id, {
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

    await this.scans.saveFindings(row.id, {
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
      await this.summaries.recordScanResult(item.id, finishedAt, total);
    }

    if (status === 'canceled' || !(await this.scans.claimNotification(row.id))) {
      return;
    }

    await this.publishScanResult(item, subscription, row);

    // A clean scan can end the threat condition (a later full scan supersedes earlier findings). Scans that found
    // something never do: their findings may not be readable (yet).
    if (status === 'completed' && total === 0) {
      await this.resolveThreatsIfClear(item);
    }
  }

  private async readFindings(
    item: ServiceRecord,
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
    item: ServiceRecord,
    subscription: SubscriptionRecord,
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

      this.events.publish(
        scan.status === 'completed' ? 'antivirus_scan.completed' : 'antivirus_scan.failed',
        event,
        subscription.userId,
      );

      if (scan.infectedFiles > 0) {
        const plan = await this.plans.findByIdOrThrow(subscription.planId).catch(() => null);

        this.events.publish(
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
          plan
            ? {
                subscription,
                planName: plan.name,
                context: {
                  serviceName: item.hostname?.trim() || subscription.number || plan.name,
                  threatCount: String(scan.infectedFiles),
                },
              }
            : undefined,
        );
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Antivirus scan result notification failed for scan ${scan.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async resolveAddonKey(subscriptionId: string): Promise<string> {
    const rows = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);

    return rows.find((row) => row.addon?.moduleKey === ANTIVIRUS_MODULE_KEY)?.addon?.key ?? ANTIVIRUS_MODULE_KEY;
  }
}
