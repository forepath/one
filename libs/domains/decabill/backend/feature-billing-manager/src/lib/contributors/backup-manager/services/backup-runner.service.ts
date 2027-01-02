import { randomBytes, randomUUID } from 'node:crypto';

import { isDetachedRunStarted } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger, Optional } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { AppStoreModuleApi } from '../../application-store/services/app-store-module-api.service';
import {
  BACKUP_OPEN_RESTORE_STATUSES,
  type BackupContents,
  type BackupErrorCode,
  type BackupRunTrigger,
} from '../constants/backup-manager.constants';
import {
  backupConcurrency,
  backupHistoryDays,
  backupMaxHours,
  backupSafetyDays,
} from '../constants/backup-manager.settings';
import type { BackupPlanEntity } from '../entities/backup-plan.entity';
import type { BackupRestoreEntity } from '../entities/backup-restore.entity';
import type { BackupRunEntity } from '../entities/backup-run.entity';
import type { BackupSetEntity } from '../entities/backup-set.entity';
import type { BackupTargetEntity } from '../entities/backup-target.entity';
import { BackupPlansRepository } from '../repositories/backup-plans.repository';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';
import {
  buildBackupRecoverScript,
  buildBackupStartScript,
  buildBackupStatusScript,
  buildBackupStopScript,
} from '../utils/backup-host-script.utils';
import { backupErrorOfExit, type BackupHostResult, parseBackupHostResult } from '../utils/backup-parse.utils';
import { overdueBaseline } from '../utils/backup-plan.utils';
import { restoreScriptInput } from '../utils/backup-restore-input.utils';
import { buildRestoreScript } from '../utils/backup-restore-script.utils';
import { selectExpiredBackups } from '../utils/backup-retention.utils';
import { buildBackupCleanupScript, buildBackupRunScript } from '../utils/backup-run-script.utils';
import { isBackupOverdue, isNewFullSetDue, nextBackupRun } from '../utils/backup-schedule.utils';
import { backupServiceFolder, buildTargetEnv, targetLocation } from '../utils/backup-target.utils';

import { BackupAccessService, backupServiceName, type BackupServiceContext } from './backup-access.service';
import { BackupEventsService } from './backup-events.service';
import { BackupHostService } from './backup-host.service';
import { BackupSetupService } from './backup-setup.service';

const START_TIMEOUT_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** A restarted server gets this long to come back and start its applications. */
const FINISH_TIMEOUT_MS = 2 * HOUR_MS;
/** Failed removals are tried again after this pause. */
const CLEANUP_RETRY_MS = 6 * HOUR_MS;
/** A run the server does not know (yet) is given up after this. */
const UNKNOWN_GRACE_MS = 10 * 60_000;
const CHECK_INTERVAL_MS = 7 * DAY_MS;

/**
 * Works through backups, restores and removals: queues due plans, starts one task per server, follows running ones and
 * finishes them. Every status change is a conditional update, so the API process (kick after a click) and the worker
 * can run this at the same time. The work itself runs detached on the server and survives restarts of Decabill.
 */
@Injectable()
export class BackupRunnerService {
  private readonly logger = new Logger(BackupRunnerService.name);
  private kicked: Promise<void> | null = null;

  constructor(
    private readonly plans: BackupPlansRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly host: BackupHostService,
    private readonly setup: BackupSetupService,
    private readonly events: BackupEventsService,
    @Optional() private readonly applications?: AppStoreModuleApi,
    @Optional() private readonly sink?: BillingNotificationSinkService,
  ) {}

  /** Starts queued work right after a click (the worker job would do it within its interval). */
  kick(): void {
    this.kicked ??= this.startQueued()
      .catch((error: unknown) => this.logger.warn(`Starting backups failed: ${message(error)}`))
      .finally(() => {
        this.kicked = null;
      });
  }

  /** Worker job of one tenant. */
  async tick(now = new Date()): Promise<void> {
    const steps: Array<[string, () => Promise<void>]> = [
      ['queue', () => this.queueDue(now)],
      ['follow', () => this.followRunning(now)],
      ['restores', () => this.followRestores(now)],
      ['start', () => this.startQueued()],
      ['cleanup', () => this.cleanup(now)],
      ['overdue', () => this.checkOverdue(now)],
      ['prune', () => this.prune(now)],
    ];

    for (const [name, step] of steps) {
      try {
        await step();
      } catch (error) {
        this.logger.warn(`Backup step ${name} failed: ${message(error)}`);
      }
    }
  }

  async targetOf(plan: Pick<BackupPlanEntity, 'targetId' | 'userId'>): Promise<BackupTargetEntity | null> {
    const target = plan.targetId
      ? await this.targets.findById(plan.targetId)
      : await this.targets.findDefault(plan.userId);

    return target?.userId === plan.userId ? target : null;
  }

  async queue(
    plan: BackupPlanEntity,
    serviceName: string,
    trigger: BackupRunTrigger,
    actorUserId: string | null,
  ): Promise<BackupRunEntity> {
    return await this.runs.create({
      userId: plan.userId,
      subscriptionId: plan.subscriptionId,
      subscriptionItemId: plan.subscriptionItemId,
      serviceName,
      planId: plan.id,
      planName: plan.name,
      kind: 'backup',
      trigger,
      mode: plan.mode,
      status: 'queued',
      contents: plan.contents,
      stopContainers: plan.stopContainers,
      pauseSeconds: plan.pauseContainers ? plan.maxPauseSeconds : null,
      actorUserId,
      queuedAt: new Date(),
    });
  }

  /** Stops a queued or running backup. */
  async cancelRun(run: BackupRunEntity): Promise<boolean> {
    const finished = { status: 'canceled' as const, finishedAt: new Date(), progress: null };

    if (await this.runs.transition(run.id, 'queued', finished)) return true;

    if (!(await this.runs.transition(run.id, 'running', finished))) return false;

    await this.stopOnHost(run.subscriptionId, run.subscriptionItemId, run.id);

    return true;
  }

  async cancelRestore(restore: BackupRestoreEntity): Promise<boolean> {
    const finished = { status: 'canceled' as const, finishedAt: new Date() };

    for (const status of ['waiting', 'queued'] as const) {
      if (await this.restores.transition(restore.id, status, finished)) {
        const safety = restore.safetyRunId ? await this.runs.findById(restore.safetyRunId) : null;

        if (safety) await this.cancelRun(safety);

        return true;
      }
    }

    return false;
  }

  /** Missed starts (worker down, server suspended) run once, then the plan continues with its next regular start. */
  async queueDue(now: Date): Promise<void> {
    for (const plan of await this.plans.findDue(now)) {
      if (!(await this.plans.advance(plan, nextBackupRun(plan.schedule, now)))) continue;

      const context = await this.access.find(plan.subscriptionId, plan.subscriptionItemId);

      if (!context || context.item.suspendedAt || !(await this.targetOf(plan))) continue;

      if (await this.runs.findOpenByPlan(plan.id)) continue;

      await this.queue(plan, context.serviceName, 'schedule', null);
    }
  }

  /** Starts queued backups and restores, at most one task per server. */
  async startQueued(): Promise<void> {
    const queuedRestores = (await this.restores.findOpen()).filter((restore) => restore.status === 'queued');

    await this.each(queuedRestores, async (restore) => {
      if (await this.isBusy(restore.subscriptionItemId)) return;

      await this.startRestore(restore);
    });

    // Oldest first; a second one for the same server waits for the first.
    const started = new Set<string>();
    const queued = (await this.runs.findByStatus('queued')).filter((run) => {
      if (started.has(run.subscriptionItemId)) return false;

      started.add(run.subscriptionItemId);

      return true;
    });

    await this.each(queued, async (run) => {
      if (await this.isBusy(run.subscriptionItemId)) return;

      await this.startRun(run);
    });
  }

  private async isBusy(itemId: string): Promise<boolean> {
    return await this.sets.isItemBusy(itemId);
  }

  private async startRun(run: BackupRunEntity): Promise<void> {
    if (!(await this.runs.transition(run.id, 'queued', { status: 'running', startedAt: new Date(), progress: 0 }))) {
      return;
    }

    run.status = 'running';
    run.startedAt = new Date();

    const context = await this.access.find(run.subscriptionId, run.subscriptionItemId);

    if (!context || context.item.suspendedAt) return await this.failRun(run, 'server_unreachable');

    let set: BackupSetEntity;
    let target: BackupTargetEntity;

    try {
      const resolved = await this.resolveSet(run);

      if (!resolved) return await this.failRun(run, 'target_missing');

      ({ set, target } = resolved);
      run.setId = set.id;
      await this.runs.update(run.id, { setId: set.id });
    } catch (error) {
      this.logger.warn(`Preparing backup ${run.id} failed: ${message(error)}`);

      return await this.failRun(run, 'backup_failed');
    }

    const contents = await this.resolveContents(run);
    const script = buildBackupRunScript({
      runId: run.id,
      ...contents,
      stopContainers: run.stopContainers,
      pauseSeconds: run.pauseSeconds ?? null,
      createSet: !set.initialized,
      check:
        target.type === 'ftp' ||
        target.type === 'ftps' ||
        Date.now() - (set.lastCheckAt ?? set.createdAt).getTime() > CHECK_INTERVAL_MS,
    });
    const error = await this.startOnHost(context.item, run.id, script, buildTargetEnv(target, set));

    if (error) await this.failRun(run, error);
  }

  /** Applications become their Compose projects; the rest is used as stored. */
  private async resolveContents(run: BackupRunEntity): Promise<Omit<BackupContents, 'applications'>> {
    const { applications, ...contents } = run.contents;

    if (applications.length === 0 || !this.applications) return contents;

    const installed = await this.applications.listProjects(run.subscriptionItemId);

    return {
      ...contents,
      projects: [
        ...new Set([
          ...contents.projects,
          ...installed.filter((app) => applications.includes(app.installationId)).map((app) => app.project),
        ]),
      ],
    };
  }

  /** The set a backup goes to: safety backups bring theirs, full backups and due fulls start a new one. */
  private async resolveSet(run: BackupRunEntity): Promise<{ set: BackupSetEntity; target: BackupTargetEntity } | null> {
    if (run.setId) {
      const set = await this.sets.findById(run.setId);
      const target = set ? await this.targets.findById(set.targetId) : null;

      return set && target && target.userId === run.userId ? { set, target } : null;
    }

    const plan = run.planId ? await this.plans.findById(run.planId) : null;
    const target = plan ? await this.targetOf(plan) : null;

    if (!plan || !target) return null;

    const current = run.mode === 'full' ? null : await this.sets.findCurrent(plan.id, target.id);

    if (current && !isNewFullSetDue(plan.fullInterval, current.createdAt, new Date())) return { set: current, target };

    return { set: await this.createSet(run, target, plan.id), target };
  }

  async createSet(
    owner: Pick<BackupRunEntity, 'userId' | 'subscriptionItemId'>,
    target: BackupTargetEntity,
    planId: string | null,
  ): Promise<BackupSetEntity> {
    const [existing] = await this.sets.findByItem(owner.subscriptionItemId);
    const id = randomUUID();

    return await this.sets.create({
      id,
      userId: owner.userId,
      targetId: target.id,
      subscriptionItemId: owner.subscriptionItemId,
      planId,
      path: `${backupServiceFolder(owner.subscriptionItemId)}/${id}`,
      // One password per service: a single recovery kit opens all of its sets.
      password: existing?.password ?? randomBytes(32).toString('base64url'),
      // Safety backups are single: their set takes nothing else.
      retired: planId === null,
    });
  }

  private async startRestore(restore: BackupRestoreEntity): Promise<void> {
    const started = { status: 'running' as const, startedAt: new Date() };

    if (!(await this.restores.transition(restore.id, 'queued', started))) return;

    Object.assign(restore, started);

    const run = await this.runs.findById(restore.runId);
    const set = run?.setId ? await this.sets.findById(run.setId) : null;
    const target = set ? await this.targets.findById(set.targetId) : null;
    const context = await this.access.find(restore.subscriptionId, restore.subscriptionItemId);

    // Checked again right before the credentials leave: source, storage and destination belong to one customer.
    if (!run || !set || !target || [run.userId, set.userId, target.userId].some((id) => id !== restore.userId)) {
      return await this.failRestore(restore, 'set_missing');
    }

    if (!context || context.ownerUserId !== restore.userId || context.item.suspendedAt) {
      return await this.failRestore(restore, 'server_unreachable');
    }

    const script = buildRestoreScript(restoreScriptInput(restore, run));
    const error = await this.startOnHost(context.item, restore.id, script, buildTargetEnv(target, set));

    if (error) await this.failRestore(restore, error);
  }

  /** Null when started. The tools are installed first when they are missing. */
  private async startOnHost(
    item: SubscriptionItemEntity,
    runId: string,
    script: string,
    env: string,
  ): Promise<BackupErrorCode | null> {
    if ((await this.setup.probe(item)) !== 'ready' && !(await this.setup.install(item))) {
      return (await this.host.canReach(item)) ? 'tools_missing' : 'server_unreachable';
    }

    try {
      const result = await this.host.run(item, buildBackupStartScript(runId, script), {
        input: env,
        timeoutMs: START_TIMEOUT_MS,
      });

      if (result.code === 0 && isDetachedRunStarted(result.stdout)) return null;

      this.logger.warn(`Backup task ${runId} did not start on item ${item.id}: exit ${result.code}`);

      return 'backup_failed';
    } catch (error) {
      this.logger.warn(`Backup task ${runId} did not start on item ${item.id}: ${message(error)}`);

      return 'server_unreachable';
    }
  }

  async followRunning(now: Date): Promise<void> {
    await this.each(await this.runs.findByStatus('running'), async (run) => {
      const context = await this.access.find(run.subscriptionId, run.subscriptionItemId);
      const age = now.getTime() - (run.startedAt ?? run.queuedAt).getTime();

      if (!context) return await this.failRun(run, 'interrupted');

      if (age > backupMaxHours() * HOUR_MS) {
        await this.stopOnHost(run.subscriptionId, run.subscriptionItemId, run.id);

        return await this.failRun(run, 'timeout');
      }

      const result = await this.readResult(context.item, run.id);

      if (!result) return;

      if (result.state === 'exited') return await this.finishRun(run, result);

      if (result.state === 'lost' || (result.state === 'unknown' && age > UNKNOWN_GRACE_MS)) {
        await this.recoverOnHost(context.item, run.id);

        return await this.failRun(run, 'interrupted', result);
      }

      if (result.state === 'running') {
        await this.runs.transition(run.id, 'running', { progress: result.progress ?? run.progress, log: result.log });
      }
    });
  }

  private async finishRun(run: BackupRunEntity, result: BackupHostResult): Promise<void> {
    const set = run.setId ? await this.sets.findById(run.setId) : null;

    if (set) await this.noteAccess(set, result);

    if (result.exitCode !== 0 || !result.snapshots.some((snapshot) => snapshot.kind === 'files')) {
      const error = backupErrorOfExit(result.exitCode, 'backup_failed');

      // The set is gone or broken: the next backup starts a new one instead of failing forever.
      if (set && ['set_missing', 'wrong_password', 'check_failed'].includes(error)) {
        await this.sets.update(set.id, { retired: true });
      }

      return await this.failRun(run, error, result);
    }

    const data: Partial<BackupRunEntity> = {
      status: result.warnings.length > 0 ? 'warning' : 'succeeded',
      finishedAt: new Date(),
      progress: null,
      error: null,
      log: result.log,
      warnings: result.warnings,
      snapshots: result.snapshots,
      manifest: result.manifest,
      filesTotal: text(result.filesTotal),
      bytesTotal: text(result.bytesTotal),
      bytesAdded: text(result.bytesAdded),
    };

    if (!(await this.runs.transition(run.id, 'running', data))) return;

    Object.assign(run, data);

    const target = set ? await this.targets.findById(set.targetId) : null;

    if (target) {
      await this.targets.update(target.id, { status: 'verified', lastVerifiedAt: new Date(), lastError: null });
    }

    if (run.planId && set) await this.afterPlanBackup(run, set);

    await this.events.runFinished(run, target?.name ?? null);
    this.sink?.signalStateChange();
  }

  /** Remembers what the access to the target showed: first use of the set, its check, the SFTP host key. */
  private async noteAccess(set: BackupSetEntity, result: BackupHostResult): Promise<void> {
    if (result.initialized || result.checked) {
      await this.sets.update(set.id, {
        ...(result.initialized ? { initialized: true } : {}),
        ...(result.checked ? { lastCheckAt: new Date() } : {}),
      });
    }

    // The run names the server it used: the target may point to another one by now.
    if (result.hostKeys.length > 0 && result.hostKeyServer) {
      await this.targets.pinHostKeys(set.targetId, result.hostKeyServer, result.hostKeys);
    }
  }

  private async afterPlanBackup(run: BackupRunEntity, set: BackupSetEntity): Promise<void> {
    const plan = run.planId ? await this.plans.findById(run.planId) : null;

    if (!plan) return;

    if (run.mode === 'full') {
      await this.sets.update(set.id, { retired: true });
    }

    await this.sets.retireOthers(plan.id, set.targetId, set.id);
    await this.plans.update(plan.id, { overdueNotifiedAt: null });

    // Retention counts per plan and target: backups on a former target stay until they are deleted by hand.
    const setIds = (await this.sets.findByItem(run.subscriptionItemId))
      .filter((entry) => entry.planId === plan.id && entry.targetId === set.targetId)
      .map((entry) => entry.id);
    const usable = await this.runs.findUsableBySets(setIds);

    await this.runs.markDeleting(
      selectExpiredBackups(
        usable.map((entry) => ({ id: entry.id, finishedAt: entry.finishedAt ?? entry.queuedAt })),
        plan.retention,
        plan.schedule.timezone,
      ),
    );
  }

  private async failRun(run: BackupRunEntity, error: BackupErrorCode, result?: BackupHostResult): Promise<void> {
    const data: Partial<BackupRunEntity> = {
      status: 'failed',
      error,
      finishedAt: new Date(),
      progress: null,
      ...(result ? { log: result.log, warnings: result.warnings } : {}),
    };

    if (!(await this.runs.transition(run.id, 'running', data))) return;

    Object.assign(run, data);

    const set = run.setId ? await this.sets.findById(run.setId) : null;
    const target = set ? await this.targets.findById(set.targetId) : null;

    if (target && (error.startsWith('target_') || error === 'no_space')) {
      await this.targets.update(target.id, { status: 'failed', lastError: error });
    }

    // A failed full backup leaves nothing usable: its set is removed.
    if (set && run.mode === 'full' && run.planId) await this.sets.update(set.id, { retired: true });

    await this.events.runFinished(run, target?.name ?? null);
    this.sink?.signalStateChange();
  }

  async followRestores(now: Date): Promise<void> {
    await this.each(await this.restores.findOpen(), async (restore) => {
      if (restore.status === 'waiting') return await this.followSafetyBackup(restore);

      if (restore.status !== 'running' && restore.status !== 'finishing') return;

      const context = await this.access.find(restore.subscriptionId, restore.subscriptionItemId);
      const age = now.getTime() - (restore.startedAt ?? restore.queuedAt).getTime();

      if (!context) return await this.failRestore(restore, 'interrupted');

      const result = await this.readResult(context.item, restore.id);

      if (restore.status === 'finishing') {
        if (result && result.finishedCode !== null) return await this.finishRestore(restore, result);

        // startedAt is moved to the restart when the server goes down.
        if (age > FINISH_TIMEOUT_MS) await this.failRestore(restore, 'timeout', result ?? undefined);

        return;
      }

      if (age > backupMaxHours() * HOUR_MS) {
        await this.stopOnHost(restore.subscriptionId, restore.subscriptionItemId, restore.id);

        return await this.failRestore(restore, 'timeout', result ?? undefined);
      }

      if (!result) return;

      // The restart can come between two looks: then the run is gone, but its restart mark or result is there.
      if (result.restarting && (result.state !== 'running' || result.finishedCode !== null)) {
        await this.restores.transition(restore.id, 'running', {
          status: 'finishing',
          startedAt: new Date(),
          log: result.log,
        });

        return;
      }

      if (result.state === 'exited') {
        return result.exitCode === 0
          ? await this.finishRestore(restore, result)
          : await this.failRestore(restore, backupErrorOfExit(result.exitCode, 'restore_failed'), result);
      }

      if (result.state === 'lost' || (result.state === 'unknown' && age > UNKNOWN_GRACE_MS)) {
        await this.recoverOnHost(context.item, restore.id);

        return await this.failRestore(restore, 'interrupted', {
          ...result,
          warnings: [...new Set([...result.warnings, ...result.left])],
        });
      }

      await this.restores.transition(restore.id, 'running', { log: result.log });
    });
  }

  private async followSafetyBackup(restore: BackupRestoreEntity): Promise<void> {
    const safety = restore.safetyRunId ? await this.runs.findById(restore.safetyRunId) : null;

    if (safety && (safety.status === 'queued' || safety.status === 'running')) return;

    // Nothing of the selection exists on the server: nothing gets overwritten.
    const done =
      safety && (safety.status === 'succeeded' || safety.status === 'warning' || safety.error === 'nothing_to_back_up');

    if (done) {
      await this.restores.transition(restore.id, 'waiting', { status: 'queued' });
    } else {
      await this.failRestore(restore, 'safety_backup_failed');
    }
  }

  private async finishRestore(restore: BackupRestoreEntity, result: BackupHostResult): Promise<void> {
    const failed = result.finishedCode !== null && result.finishedCode !== 0;
    const data: Partial<BackupRestoreEntity> = {
      status: failed ? 'failed' : result.warnings.length > 0 ? 'warning' : 'succeeded',
      error: failed ? 'restore_failed' : null,
      warnings: result.warnings,
      log: result.log,
      finishedAt: new Date(),
    };

    if (!(await this.restores.transition(restore.id, restore.status, data))) return;

    this.events.restoreFinished(Object.assign(restore, data));
  }

  private async failRestore(
    restore: BackupRestoreEntity,
    error: BackupErrorCode,
    result?: BackupHostResult,
  ): Promise<void> {
    const data: Partial<BackupRestoreEntity> = {
      status: 'failed',
      error,
      finishedAt: new Date(),
      ...(result ? { log: result.log, warnings: result.warnings } : {}),
    };

    if (!(await this.restores.transition(restore.id, restore.status, data))) return;

    this.events.restoreFinished(Object.assign(restore, data));
  }

  /** Removes expired and deleted backups from the targets, through a server of the customer. */
  async cleanup(now: Date): Promise<void> {
    await this.runs.markExpiredSafety(new Date(now.getTime() - backupSafetyDays() * DAY_MS));

    await this.each(await this.sets.findCleaning(), (set) => this.followCleanup(set, now));

    const claimed = new Set<string>();

    for (const set of await this.sets.findCleanupCandidates(new Date(now.getTime() - CLEANUP_RETRY_MS))) {
      if (await this.isReadByRestore(set.id)) continue;

      const deleting = await this.runs.findDeletingBySet(set.id);
      const remaining = await this.runs.findUsableBySets([set.id]);

      // Nothing ever reached the target.
      if (!set.initialized && remaining.length === 0) {
        await this.dropSet(set, deleting);
        continue;
      }

      const target = await this.targets.findById(set.targetId);
      const via = target ? await this.serverFor(set) : null;

      if (!target || !via || claimed.has(via.item.id) || (await this.isBusy(via.item.id))) continue;

      claimed.add(via.item.id);

      const cleanupId = randomUUID();

      if (!(await this.sets.claimCleanup(set.id, cleanupId, via.item.id))) continue;

      const purge = remaining.length === 0;
      const script = buildBackupCleanupScript({
        runId: cleanupId,
        snapshotIds: deleting.flatMap((run) => run.snapshots.map((snapshot) => snapshot.id)),
        purgeLocation: purge ? targetLocation(target, set.path) : null,
      });

      if (await this.startOnHost(via.item, cleanupId, script, buildTargetEnv(target, set))) {
        await this.sets.update(set.id, { cleanupRunId: null, cleanupItemId: null });
      }
    }
  }

  private async followCleanup(set: BackupSetEntity, now: Date): Promise<void> {
    if (!set.cleanupRunId || !set.cleanupItemId) return;

    const release = () => this.sets.update(set.id, { cleanupRunId: null, cleanupItemId: null });
    const context = await this.access.assertOwnItem(set.cleanupItemId, set.userId).catch(() => null);
    const age = now.getTime() - (set.cleanupAt?.getTime() ?? 0);

    if (!context) return await release();

    const result = await this.readResult(context.item, set.cleanupRunId);

    if (!result) {
      if (age > backupMaxHours() * HOUR_MS) await release();

      return;
    }

    if (result.state === 'running' && age <= backupMaxHours() * HOUR_MS) return;

    if (result.state === 'unknown' && age < UNKNOWN_GRACE_MS) return;

    if (result.state === 'exited' && result.exitCode === 0) {
      // Only what was marked before the removal started: a backup deleted meanwhile waits for the next one.
      const removed = (await this.runs.findDeletingBySet(set.id)).filter(
        (run) => run.deletingSince !== null && set.cleanupAt !== null && run.deletingSince <= set.cleanupAt,
      );

      if ((await this.runs.findUsableBySets([set.id])).length === 0 && set.retired) {
        await this.dropSet(set, removed);
      } else {
        await this.runs.deleteByIds(removed.map((run) => run.id));
        await this.sets.update(set.id, { cleanupRunId: null, cleanupItemId: null, cleanupAt: null });
      }

      return;
    }

    if (result.state === 'running') await this.stopOnHost(context.subscription.id, context.item.id, set.cleanupRunId);

    this.logger.warn(`Removing backups of set ${set.id} failed: exit ${result.exitCode ?? result.state}`);
    await release();
  }

  private async dropSet(set: BackupSetEntity, deleting: BackupRunEntity[]): Promise<void> {
    await this.runs.deleteByIds(deleting.map((run) => run.id));
    await this.runs.detachUnusable(set.id);
    await this.sets.delete(set.id);
  }

  /** The backed-up service, otherwise any other service of the same customer with the add-on. */
  async serverFor(set: Pick<BackupSetEntity, 'subscriptionItemId' | 'userId'>): Promise<BackupServiceContext | null> {
    const own = await this.access.assertOwnItem(set.subscriptionItemId, set.userId).catch(() => null);

    if (own) return own;

    for (const item of await this.access.servicesOf(set.userId)) {
      const other = await this.access.assertOwnItem(item.id, set.userId).catch(() => null);

      if (other) return other;
    }

    return null;
  }

  private async isReadByRestore(setId: string): Promise<boolean> {
    for (const restore of await this.restores.findOpen()) {
      if ((BACKUP_OPEN_RESTORE_STATUSES as readonly string[]).includes(restore.status)) {
        const run = await this.runs.findById(restore.runId);

        if (run?.setId === setId) return true;
      }
    }

    return false;
  }

  async checkOverdue(now: Date): Promise<void> {
    const candidates = (await this.plans.findEnabled()).filter(
      (plan) => !plan.overdueNotifiedAt && isBackupOverdue(plan.schedule, plan.activeSince, now),
    );
    const latest = await this.runs.findLatestByPlans(
      candidates.map((plan) => plan.id),
      true,
    );

    for (const plan of candidates) {
      const target = await this.targetOf(plan);
      const success = latest.get(plan.id) ?? null;

      if (!target || !isBackupOverdue(plan.schedule, overdueBaseline(plan, target, success), now)) continue;

      const context = await this.access.find(plan.subscriptionId, plan.subscriptionItemId);

      if (!context || context.item.suspendedAt) continue;

      await this.plans.update(plan.id, { overdueNotifiedAt: now });
      await this.events.overdue(
        plan,
        backupServiceName(context.item, context.subscription),
        success?.finishedAt ?? null,
      );
      this.sink?.signalStateChange();
    }
  }

  private async prune(now: Date): Promise<void> {
    await this.runs.pruneHistory(new Date(now.getTime() - backupHistoryDays() * DAY_MS));
  }

  private async readResult(item: SubscriptionItemEntity, runId: string): Promise<BackupHostResult | null> {
    try {
      const result = await this.host.run(item, buildBackupStatusScript(runId), { waitForSshMs: 10_000 });

      return result.code === 0 ? parseBackupHostResult(result.stdout, runId) : null;
    } catch {
      // Not reachable right now (restart, network): looked at again next time.
      return null;
    }
  }

  private async stopOnHost(subscriptionId: string, itemId: string, runId: string): Promise<void> {
    const context = await this.access.find(subscriptionId, itemId);

    if (!context) return;

    await this.host
      .run(context.item, buildBackupStopScript(runId), { timeoutMs: 120_000 })
      .catch((error: unknown) => this.logger.warn(`Stopping ${runId} failed: ${message(error)}`));
  }

  private async recoverOnHost(item: SubscriptionItemEntity, runId: string): Promise<void> {
    await this.host
      .run(item, buildBackupRecoverScript(runId), { timeoutMs: 120_000 })
      .catch((error: unknown) => this.logger.warn(`Recovering ${runId} failed: ${message(error)}`));
  }

  private async each<T>(items: readonly T[], worker: (item: T) => Promise<void>): Promise<void> {
    let next = 0;

    await Promise.all(
      Array.from({ length: Math.min(backupConcurrency(), items.length) }, async () => {
        while (next < items.length) {
          const item = items[next++];

          await worker(item).catch((error: unknown) => this.logger.warn(`Backup task failed: ${message(error)}`));
        }
      }),
    );
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function text(value: number | null): string | null {
  return value === null ? null : String(value);
}
