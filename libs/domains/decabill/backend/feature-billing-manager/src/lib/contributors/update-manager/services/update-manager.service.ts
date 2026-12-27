import { isIP } from 'node:net';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { AddonsRepository } from '../../../repositories/addons.repository';
import { ServicePlansRepository } from '../../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { NodeExecutionService, type NodeExecResult } from '../../../services/node-execution.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import {
  buildDetachedRunCleanupScript,
  buildDetachedRunStartScript,
  buildDetachedRunStatusScript,
  buildDetachedRunStopScript,
  isDetachedRunStarted,
  parseDetachedRunStatus,
  type DetachedRunStatus,
} from '../../../utils/scripts/host-detached-run.utils';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE,
  UPDATE_MANAGER_ADDON_PROTECTED_PACKAGES,
  UPDATE_MANAGER_AUTOMATIC_MODES,
  UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES,
  UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
  UPDATE_MANAGER_LIVE_LOG_BYTES,
  UPDATE_MANAGER_MAX_RUNS_LISTED,
  UPDATE_MANAGER_MODULE_KEY,
  UPDATE_MANAGER_PROTECTED_PACKAGES,
  UPDATE_MANAGER_PROTECTED_PREFIXES,
  UPDATE_MANAGER_PURPOSE,
  UPDATE_MANAGER_RUN_MAX_DURATION_MS,
  UPDATE_MANAGER_RUN_MODULE,
  UPDATE_MANAGER_SETUP_PURPOSE,
  UPDATE_MANAGER_STORED_LOG_BYTES,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
  type UpdateManagerRunAction,
  type UpdateManagerRunStatus,
  type UpdateManagerUpgradeScope,
} from '../constants/update-manager.constants';
import type {
  UpdateManagerHistoryResponseDto,
  UpdateManagerOverviewDto,
  UpdateManagerRebootResponseDto,
  UpdateManagerRunDetailDto,
  UpdateManagerRunDto,
  UpdateManagerRunsResponseDto,
} from '../dto/update-manager.dto';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import {
  UpdateManagerRunsRepository,
  UpdateManagerTaskRunningError,
} from '../repositories/update-manager-runs.repository';
import { UpdateManagerSummariesRepository } from '../repositories/update-manager-summaries.repository';
import {
  parseUpdateManagerHistory,
  parseUpdateManagerProbe,
  UPDATE_MANAGER_HISTORY_SCRIPT,
  UPDATE_MANAGER_OVERVIEW_SCRIPT,
  type UpdateManagerHostProbe,
} from '../utils/update-manager-host.utils';
import { updateManagerStateNotices, updateManagerStateResolutions } from '../utils/update-manager-notices.utils';
import {
  assertPackageNames,
  buildUpdateManagerRebootCommand,
  buildUpdateManagerRunScript,
  UPDATE_MANAGER_CAPABILITIES,
  UPDATE_MANAGER_NETWORK_PENDING_MARKER,
  type UpdateManagerRunSpec,
} from '../utils/update-manager-run.utils';

/** Probe and history read local caches; store listings (snap, flatpak, brew) stop after 45 seconds each. */
const PROBE_TIMEOUT_MS = 180_000;
const START_TIMEOUT_MS = 60_000;
const STATUS_TIMEOUT_MS = 60_000;
const DEFAULT_SSH_WAIT_MS = 60_000;
/** Activation right after provisioning: sshd of a fresh server may take a while. */
const ACTIVATION_SSH_WAIT_MS = 10 * 60_000;

/** Deactivation removal: how often and how long to wait for a task that still runs. */
export const UNINSTALL_WAIT_POLL_MS = 15_000;
export const UNINSTALL_WAIT_MAX_MS = 45 * 60_000;
const TASK_RUNNING_MESSAGE = 'Another Update Manager task is running on this service';
const NETWORK_PENDING_MESSAGE =
  'A Network Manager change on this server is waiting for confirmation. Reboot once it is confirmed or rolled back.';

export interface UpdateManagerAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  /** Admin actions: the acting admin (audit). */
  actorUserId?: string;
}

interface RunRequest {
  action: Exclude<UpdateManagerRunAction, 'reboot'>;
  manager?: UpdateManagerPackageManager | null;
  packages?: string[];
  scope?: UpdateManagerUpgradeScope;
  mode?: UpdateManagerAutomaticMode;
}

/**
 * Update Manager of a service: reads the package state of the host (apt, dnf, snap, flatpak, Homebrew) and runs package
 * tasks as detached units on the host (through the node agent when connected, otherwise over SSH). Every write is
 * audited (`update_manager.<resourceType>.<action>`) and published as `addon.action_performed`; finished runs publish
 * `system_update.completed` / `system_update.failed` once.
 */
@Injectable()
export class UpdateManagerService {
  private readonly logger = new Logger(UpdateManagerService.name);
  /** Items with a background tooling start in progress (one per server and process). */
  private readonly toolingStarts = new Set<string>();

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly nodeExecution: NodeExecutionService,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly runsRepository: UpdateManagerRunsRepository,
    private readonly summariesRepository: UpdateManagerSummariesRepository,
    private readonly addonsRepository: AddonsRepository,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

  // ---- Reads ----

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerOverviewDto> {
    const item = await this.assertAccess(subscriptionId, itemId, options);

    await this.assertReachable(item);

    const probe = await this.probeHost(item);
    const activeRun = await this.runsRepository.findRunningForItem(item.id);

    await this.persistSummary(item, probe);

    return this.buildOverview(probe, activeRun);
  }

  async getHistory(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerHistoryResponseDto> {
    const item = await this.assertAccess(subscriptionId, itemId, options);

    await this.assertReachable(item);

    const result = await this.runOnHost(item, UPDATE_MANAGER_HISTORY_SCRIPT, PROBE_TIMEOUT_MS);

    if (result.code !== 0) {
      this.logger.warn(`Update Manager history failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException('The package history could not be read');
    }

    return { entries: parseUpdateManagerHistory(result.stdout), collectedAt: new Date().toISOString() };
  }

  async listRuns(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunsResponseDto> {
    const item = await this.assertAccess(subscriptionId, itemId, options);
    const runs = await this.runsRepository.listForItem(item.id, UPDATE_MANAGER_MAX_RUNS_LISTED);

    return { runs: runs.map((run) => toRunDto(run)) };
  }

  /** A run with its log tail; a running run is checked on the host first (and finished when it ended). */
  async getRun(
    subscriptionId: string,
    itemId: string,
    runId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDetailDto> {
    const item = await this.assertAccess(subscriptionId, itemId, options);
    const run = await this.runsRepository.findForItem(item.id, runId);

    if (!run) {
      throw new NotFoundException('Update task not found');
    }

    if (run.status === 'running' && (await this.nodeExecution.canExecute(item))) {
      const statuses = await this.fetchRunStatuses(item, [run.id], UPDATE_MANAGER_LIVE_LOG_BYTES).catch(() => []);
      const status = statuses.find((entry) => entry.runId === run.id);

      if (status) {
        const finished = await this.applyRunStatus(item, run, status);

        if (finished) {
          return finished;
        }

        return { ...toRunDto(run), logTail: status.logTail };
      }
    }

    return { ...toRunDto(run), logTail: run.logTail ?? '' };
  }

  // ---- Actions ----

  async refresh(
    subscriptionId: string,
    itemId: string,
    manager: UpdateManagerPackageManager | undefined,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    return await this.startRun(subscriptionId, itemId, options, { action: 'refresh', manager: manager ?? null });
  }

  async upgrade(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; scope: UpdateManagerUpgradeScope; packages?: string[] },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    const capabilities = UPDATE_MANAGER_CAPABILITIES[input.manager];

    if (input.scope === 'security' && !capabilities.securityUpgrade) {
      throw new BadRequestException(`${input.manager} has no separate security updates`);
    }

    if (input.scope === 'packages' && (input.packages ?? []).length === 0) {
      throw new BadRequestException('Select at least one package');
    }

    return await this.startRun(subscriptionId, itemId, options, {
      action: 'upgrade',
      manager: input.manager,
      scope: input.scope,
      packages: input.scope === 'packages' ? input.packages : [],
    });
  }

  async installPackages(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; packages: string[] },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    if (!UPDATE_MANAGER_CAPABILITIES[input.manager].install) {
      throw new BadRequestException(`Packages cannot be installed with ${input.manager} here`);
    }

    return await this.startRun(subscriptionId, itemId, options, { action: 'install', ...input });
  }

  async removePackages(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; packages: string[] },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    if (!UPDATE_MANAGER_CAPABILITIES[input.manager].remove) {
      throw new BadRequestException(`Packages cannot be removed with ${input.manager} here`);
    }

    return await this.startRun(subscriptionId, itemId, options, { action: 'remove', ...input });
  }

  async holdPackages(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; packages: string[]; hold: boolean },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    if (!UPDATE_MANAGER_CAPABILITIES[input.manager].hold) {
      throw new BadRequestException(`${input.manager} packages cannot be held`);
    }

    return await this.startRun(subscriptionId, itemId, options, {
      action: input.hold ? 'hold' : 'unhold',
      manager: input.manager,
      packages: input.packages,
    });
  }

  async setAutomaticUpdates(
    subscriptionId: string,
    itemId: string,
    mode: UpdateManagerAutomaticMode,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    return await this.startRun(subscriptionId, itemId, options, { action: 'automatic-updates', mode });
  }

  async installTooling(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    return await this.startRun(subscriptionId, itemId, options, { action: 'install-tooling' });
  }

  /** Reboots the host in 15 seconds (refused while a task runs). */
  async reboot(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRebootResponseDto> {
    const { item, ownerUserId } = await this.assertAccessWithOwner(subscriptionId, itemId, options);

    await this.assertReachable(item);
    await this.assertNoRunningTask(item.id);

    const run = await this.createRun({
      subscriptionId,
      subscriptionItemId: item.id,
      action: 'reboot',
      manager: null,
      packages: [],
      option: null,
      actorUserId: options.actorUserId ?? options.userId ?? null,
      asAdmin: !!options.asAdmin,
    });
    const result = await this.runOnHost(item, buildUpdateManagerRebootCommand(run.id), START_TIMEOUT_MS);
    const scheduled = result.code === 0 && (result.stdout ?? '').includes('REBOOT_SCHEDULED');
    const networkPending = (result.stdout ?? '').includes(UPDATE_MANAGER_NETWORK_PENDING_MARKER);

    await this.runsRepository.finishIfRunning(run.id, {
      status: scheduled ? 'completed' : 'failed',
      exitCode: result.code,
      logTail: scheduled
        ? 'Reboot scheduled in 15 seconds.'
        : networkPending
          ? NETWORK_PENDING_MESSAGE
          : firstLine(result.stderr),
    });

    if (networkPending) {
      throw new ConflictException(NETWORK_PENDING_MESSAGE);
    }

    if (!scheduled) {
      throw new ConflictException('The reboot could not be scheduled');
    }

    await this.recordAction(subscriptionId, item.id, ownerUserId, options, {
      action: 'reboot',
      resourceType: 'host',
      resourceId: item.id,
    });

    return { scheduledAt: new Date(Date.now() + 15_000).toISOString() };
  }

  // ---- Module lifecycle (activation / deactivation) ----

  /**
   * Activation: starts the tooling install in the background (activation must not hold up provisioning). The detached
   * script waits for cloud-init and the host package lock itself. Failures are reported as collection failures.
   */
  startToolingInstallInBackground(params: {
    subscriptionId: string;
    itemId?: string;
    addonId?: string;
    /** Automatic updates chosen with the order; without a valid choice the default of the catalog add-on applies. */
    automaticUpdates?: unknown;
  }): boolean {
    const itemId = params.itemId;

    if (!itemId || this.toolingStarts.has(itemId)) {
      return false;
    }

    this.toolingStarts.add(itemId);
    void this.liveCatalogConfig(params.addonId)
      .then((config) =>
        this.startSystemRun(params.subscriptionId, itemId, {
          action: 'install-tooling',
          mode: toAutomaticMode(params.automaticUpdates) ?? readDefaultAutomaticMode(config),
        }),
      )
      .catch(async (error: unknown) => {
        this.logger.warn(
          `Update Manager tooling setup failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
        );
        await this.notifyCollectionFailed(params.subscriptionId, itemId, error);
      })
      .finally(() => this.toolingStarts.delete(itemId));

    return true;
  }

  /**
   * Admin-only flag `UPDATES_UNINSTALL_ON_DEACTIVATION` from the live catalog add-on (never the order-time snapshot);
   * `true`, `1` or `yes` in any case.
   */
  async uninstallOnDeactivationEnabled(addonId: string | undefined): Promise<boolean> {
    const config = await this.liveCatalogConfig(addonId);

    return parseConfigBoolean(config?.[UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION]);
  }

  /**
   * Deactivation with "uninstall on deactivation": removes the tooling in the background (best effort). The only way the
   * tooling leaves a server: there is no API to remove it while the add-on is active.
   */
  startToolingUninstallInBackground(params: { subscriptionId: string; itemId?: string }): void {
    if (!params.itemId) return;

    const itemId = params.itemId;

    void this.uninstallWhenIdle(params.subscriptionId, itemId).catch((error: unknown) =>
      this.logger.warn(
        `Update Manager tooling removal failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
  }

  /** Between two looks at a task that still runs when the add-on is removed. Overridable in tests. */
  protected uninstallWaitPollMs = UNINSTALL_WAIT_POLL_MS;
  /** Longest wait for that task before the removal gives up. Overridable in tests. */
  protected uninstallWaitMaxMs = UNINSTALL_WAIT_MAX_MS;

  /**
   * A task may still run when the add-on is removed (e.g. the tooling install of a quick add-then-remove): wait for it
   * (checking it on the host, so it finishes without waiting for the sync job), then start the removal. Gives up with a
   * warning after {@link UNINSTALL_WAIT_MAX_MS}.
   */
  private async uninstallWhenIdle(subscriptionId: string, itemId: string): Promise<void> {
    const deadline = Date.now() + this.uninstallWaitMaxMs;

    for (;;) {
      const running = await this.runsRepository.findRunningForItem(itemId);

      if (!running) {
        await this.startSystemRun(subscriptionId, itemId, { action: 'uninstall-tooling' });

        return;
      }

      if (running.action === 'uninstall-tooling') {
        return;
      }

      if (Date.now() >= deadline) {
        this.logger.warn(
          `Update Manager tooling removal for item ${itemId} gave up: task ${running.id} (${running.action}) is still running`,
        );

        return;
      }

      await this.finishRunIfEnded(subscriptionId, itemId, running);

      if (await this.runsRepository.findRunningForItem(itemId)) {
        await new Promise((resolve) => setTimeout(resolve, this.uninstallWaitPollMs));
      }
    }
  }

  /** Checks a running task on its host and finishes it when it ended (best effort). */
  private async finishRunIfEnded(subscriptionId: string, itemId: string, run: UpdateManagerRunEntity): Promise<void> {
    try {
      const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

      if (item && (await this.nodeExecution.canExecute(item))) {
        await this.syncRunsForItem(item, [run]);
      }
    } catch (error) {
      this.logger.debug?.(
        `Update Manager run check before tooling removal failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // ---- Collect jobs ----

  /** Check job: probes the host, stores the summary and removes old run files on the host. */
  async checkItem(item: SubscriptionItemEntity, retentionDays: number): Promise<void> {
    const cleanup = buildDetachedRunCleanupScript({ module: UPDATE_MANAGER_RUN_MODULE, days: retentionDays });
    const probe = await this.probeHost(item, `${cleanup}\n`);

    await this.persistSummary(item, probe);
  }

  /** Sync job: checks the running runs of one item and finishes the ones that ended. */
  async syncRunsForItem(item: SubscriptionItemEntity, runs: UpdateManagerRunEntity[]): Promise<void> {
    if (runs.length === 0) return;

    const statuses = await this.fetchRunStatuses(
      item,
      runs.map((run) => run.id),
      UPDATE_MANAGER_STORED_LOG_BYTES,
    );

    for (const run of runs) {
      const status = statuses.find((entry) => entry.runId === run.id);

      if (status) {
        await this.applyRunStatus(item, run, status);
      }
    }
  }

  /** A run whose service is gone or unreachable for good is failed without host contact. */
  async failRun(run: UpdateManagerRunEntity, reason: string): Promise<void> {
    if (await this.runsRepository.finishIfRunning(run.id, { status: 'failed', exitCode: null, logTail: reason })) {
      await this.publishRunFinished(run, 'failed', null);
    }
  }

  async getServiceSummary(itemId: string): Promise<Record<string, unknown> | null> {
    const summary = await this.summariesRepository.findByItemId(itemId);

    if (!summary) return null;

    return {
      pendingCount: summary.pendingCount,
      securityCount: summary.securityCount,
      rebootRequired: summary.rebootRequired,
      automaticUpdates: summary.automaticUpdates,
      lastCheckedAt: summary.lastCheckedAt.toISOString(),
    };
  }

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Update Manager collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
      const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((candidate) => candidate.addon?.moduleKey === UPDATE_MANAGER_MODULE_KEY);

      if (!row?.addon) return;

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
          errorMessage: 'Unable to collect update information',
        },
        subscription.userId,
      );
    } catch (publishError: unknown) {
      this.logger.warn(
        `Failed to publish Update Manager collection failure: ${publishError instanceof Error ? publishError.message : String(publishError)}`,
      );
    }
  }

  // ---- Internals ----

  private async startRun(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
    request: RunRequest,
  ): Promise<UpdateManagerRunDto> {
    const { item, ownerUserId } = await this.assertAccessWithOwner(subscriptionId, itemId, options);

    await this.assertReachable(item);

    const spec = await this.buildSpec(subscriptionId, request);
    const run = await this.launch(item, spec, {
      actorUserId: options.actorUserId ?? options.userId ?? null,
      asAdmin: !!options.asAdmin,
      waitForSshMs: DEFAULT_SSH_WAIT_MS,
    });

    await this.recordAction(subscriptionId, item.id, ownerUserId, options, {
      action: auditActionOf(request.action),
      resourceType: resourceTypeOf(request.action),
      resourceId: run.id,
      ...(request.manager ? { manager: request.manager } : {}),
      packageCount: spec.packages?.length ?? 0,
    });

    return toRunDto(run);
  }

  /** Runs started by Decabill itself (activation, deactivation): no access check of a user, owner taken from the row. */
  private async startSystemRun(subscriptionId: string, itemId: string, request: RunRequest): Promise<void> {
    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new Error('The service is not available yet');
    }

    const viaAgent = await this.nodeExecution.usesAgent(item);

    if (!viaAgent && (!item.sshPrivateKey || !safePublicIp(item))) {
      throw new Error('The service has no reachable address or SSH access yet');
    }

    const running = await this.runsRepository.findRunningForItem(item.id);

    if (running?.action === request.action) {
      return;
    }

    const spec = await this.buildSpec(subscriptionId, request);

    await this.launch(item, spec, { actorUserId: null, asAdmin: false, waitForSshMs: ACTIVATION_SSH_WAIT_MS });
  }

  private async buildSpec(subscriptionId: string, request: RunRequest): Promise<UpdateManagerRunSpec> {
    const manager = request.manager ?? null;
    let packages: string[] = [];

    try {
      packages = manager ? assertPackageNames(manager, request.packages ?? []) : [];
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid package name');
    }

    const mode = toAutomaticMode(request.mode);
    const spec: UpdateManagerRunSpec = {
      action: request.action,
      manager,
      packages,
      ...(request.scope ? { scope: request.scope } : {}),
      ...(request.action === 'automatic-updates' && mode ? { mode } : {}),
    };

    if (request.action === 'install-tooling') {
      spec.defaultAutomaticMode = mode ?? (await this.defaultAutomaticModeOf(subscriptionId));
    }

    if (manager && (request.action === 'remove' || request.action === 'install' || request.action === 'upgrade')) {
      const protectedPackages = await this.protectedPackagesFor(subscriptionId, manager);

      if (request.action === 'remove') {
        const blocked = packages.filter((name) => isProtected(name, protectedPackages));

        if (blocked.length > 0) {
          throw new BadRequestException(`Protected packages cannot be removed: ${blocked.join(', ').slice(0, 300)}`);
        }
      }

      // install / upgrade: the host's dry run refuses transactions that would remove a protected package.
      spec.protectedPackages = protectedPackages;
    }

    try {
      // Builds once to surface invalid combinations as client errors before a row is written.
      buildUpdateManagerRunScript(spec);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid update task');
    }

    return spec;
  }

  private async launch(
    item: SubscriptionItemEntity,
    spec: UpdateManagerRunSpec,
    meta: { actorUserId: string | null; asAdmin: boolean; waitForSshMs: number },
  ): Promise<UpdateManagerRunEntity> {
    await this.assertNoRunningTask(item.id);

    const run = await this.createRun({
      subscriptionId: item.subscriptionId,
      subscriptionItemId: item.id,
      action: spec.action,
      manager: spec.manager ?? null,
      packages: [...(spec.packages ?? [])],
      option: spec.scope ?? spec.mode ?? spec.defaultAutomaticMode ?? null,
      actorUserId: meta.actorUserId,
      asAdmin: meta.asAdmin,
    });
    const command = buildDetachedRunStartScript({
      module: UPDATE_MANAGER_RUN_MODULE,
      runId: run.id,
      script: buildUpdateManagerRunScript(spec),
    });
    let result: NodeExecResult;

    try {
      result = await this.runOnHost(item, command, START_TIMEOUT_MS, meta.waitForSshMs, setupPurpose(spec.action));
    } catch (error) {
      await this.runsRepository.finishIfRunning(run.id, {
        status: 'failed',
        exitCode: null,
        logTail: 'The task could not be started: the server was not reachable.',
      });
      throw error;
    }

    if (result.code !== 0 || !isDetachedRunStarted(result.stdout)) {
      this.logger.warn(
        `Update Manager task start failed on item ${item.id} (${result.transport}): exit ${result.code}`,
      );
      await this.runsRepository.finishIfRunning(run.id, {
        status: 'failed',
        exitCode: result.code,
        logTail: firstLine(result.stderr) || 'The task could not be started on the server.',
      });
      throw new ConflictException('The task could not be started on the server');
    }

    return run;
  }

  private async assertNoRunningTask(itemId: string): Promise<void> {
    if (await this.runsRepository.findRunningForItem(itemId)) {
      throw new ConflictException(TASK_RUNNING_MESSAGE);
    }
  }

  /** Writes the running row; the partial unique index (one running task per service) makes a race lose with 409. */
  private async createRun(
    input: Parameters<UpdateManagerRunsRepository['create']>[0],
  ): Promise<UpdateManagerRunEntity> {
    try {
      return await this.runsRepository.create(input);
    } catch (error) {
      if (error instanceof UpdateManagerTaskRunningError) {
        throw new ConflictException(TASK_RUNNING_MESSAGE);
      }

      throw error;
    }
  }

  /** Config defaults of the live catalog add-on (admin settings; never the order-time snapshot). */
  private async liveCatalogConfig(addonId: string | undefined): Promise<Record<string, unknown> | undefined> {
    if (!addonId) return undefined;

    try {
      return (await this.addonsRepository.findById(addonId))?.configDefaultValues ?? undefined;
    } catch (error) {
      this.logger.warn(
        `Update Manager catalog config of add-on ${addonId} unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );

      return undefined;
    }
  }

  private async fetchRunStatuses(
    item: SubscriptionItemEntity,
    runIds: string[],
    logTailBytes: number,
  ): Promise<DetachedRunStatus[]> {
    const result = await this.runOnHost(
      item,
      buildDetachedRunStatusScript({ module: UPDATE_MANAGER_RUN_MODULE, runIds, logTailBytes }),
      STATUS_TIMEOUT_MS,
    );

    if (result.code !== 0) {
      throw new Error(`Run status failed (exit ${result.code})`);
    }

    return parseDetachedRunStatus(result.stdout);
  }

  /** Finishes a run from its host status; returns the finished detail or null while it keeps running. */
  private async applyRunStatus(
    item: SubscriptionItemEntity,
    run: UpdateManagerRunEntity,
    status: DetachedRunStatus,
  ): Promise<UpdateManagerRunDetailDto | null> {
    let outcome: { status: 'completed' | 'failed'; exitCode: number | null } | null = null;

    if (status.state === 'exited') {
      outcome = { status: status.exitCode === 0 ? 'completed' : 'failed', exitCode: status.exitCode };
    } else if (status.state === 'lost' || status.state === 'unknown') {
      outcome = { status: 'failed', exitCode: null };
    } else if (Date.now() - run.startedAt.getTime() > UPDATE_MANAGER_RUN_MAX_DURATION_MS) {
      await this.runOnHost(
        item,
        buildDetachedRunStopScript({ module: UPDATE_MANAGER_RUN_MODULE, runId: run.id }),
        STATUS_TIMEOUT_MS,
      ).catch(() => undefined);
      outcome = { status: 'failed', exitCode: null };
    }

    if (!outcome) {
      return null;
    }

    const logTail = tailBytes(
      status.logTail || (status.state === 'lost' ? 'The task ended without a result (e.g. the server restarted).' : ''),
      UPDATE_MANAGER_STORED_LOG_BYTES,
    );

    if (await this.runsRepository.finishIfRunning(run.id, { ...outcome, logTail })) {
      await this.publishRunFinished(run, outcome.status, outcome.exitCode);

      // Package changes alter the summary: refresh it (best effort).
      await this.probeHost(item)
        .then((probe) => this.persistSummary(item, probe))
        .catch(() => undefined);
    }

    return {
      ...toRunDto({ ...run, status: outcome.status, exitCode: outcome.exitCode, finishedAt: new Date() }),
      logTail: status.logTail,
    };
  }

  private async publishRunFinished(
    run: UpdateManagerRunEntity,
    status: 'completed' | 'failed',
    exitCode: number | null,
  ): Promise<void> {
    try {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(run.subscriptionId);

      this.billingNotificationPublisher.publish(
        status === 'completed' ? 'system_update.completed' : 'system_update.failed',
        {
          subscriptionId: run.subscriptionId,
          itemId: run.subscriptionItemId,
          runId: run.id,
          addonKey: UPDATE_MANAGER_MODULE_KEY,
          moduleKey: UPDATE_MANAGER_MODULE_KEY,
          action: run.action,
          manager: run.manager,
          packageCount: run.packages?.length ?? 0,
          exitCode,
        },
        subscription.userId,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to publish Update Manager run result: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async probeHost(item: SubscriptionItemEntity, prefix = ''): Promise<UpdateManagerHostProbe> {
    const result = await this.runOnHost(item, `${prefix}${UPDATE_MANAGER_OVERVIEW_SCRIPT}`, PROBE_TIMEOUT_MS);

    if (result.code !== 0 || !(result.stdout ?? '').includes('@@end')) {
      this.logger.warn(`Update Manager probe failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new ConflictException('The package state of the server could not be read');
    }

    return parseUpdateManagerProbe(result.stdout);
  }

  private async persistSummary(item: SubscriptionItemEntity, probe: UpdateManagerHostProbe): Promise<void> {
    const managers = probe.managers.map((entry) => ({
      manager: entry.manager,
      pendingCount: entry.updates.length,
      securityCount: entry.updates.filter((update) => update.security).length,
    }));

    try {
      const previous = await this.summariesRepository.findByItemId(item.id);
      const securityCount = managers.reduce((sum, entry) => sum + entry.securityCount, 0);

      await this.summariesRepository.upsert({
        itemId: item.id,
        subscriptionId: item.subscriptionId,
        osId: probe.os.id?.slice(0, 64) ?? null,
        osVersion: probe.os.versionId?.slice(0, 32) ?? null,
        managers,
        pendingCount: managers.reduce((sum, entry) => sum + entry.pendingCount, 0),
        securityCount,
        rebootRequired: probe.reboot.required,
        automaticUpdates: probe.automaticUpdates,
        toolingInstalled: probe.toolingInstalled,
        lastCheckedAt: new Date(),
      });

      // `addon.notice` on state transitions only (security updates became pending, reboot became required), and their
      // resolutions on the way back (no security updates pending, no reboot required anymore).
      const notify = this.notificationSink?.forModule(UPDATE_MANAGER_MODULE_KEY, {
        subscriptionId: item.subscriptionId,
        itemId: item.id,
      });
      const next = { securityCount, rebootRequired: probe.reboot.required };

      for (const notice of updateManagerStateNotices(previous, next)) {
        notify?.(notice);
      }

      for (const resolution of updateManagerStateResolutions(previous, next)) {
        notify?.resolve?.(resolution);
      }

      // The action center derives "reboot required" / "security updates pending" from the summary: refresh on changes.
      if (
        !previous ||
        previous.rebootRequired !== next.rebootRequired ||
        previous.securityCount > 0 !== next.securityCount > 0
      ) {
        this.notificationSink?.signalStateChange();
      }
    } catch (error) {
      this.logger.warn(
        `Update Manager summary not stored for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private buildOverview(
    probe: UpdateManagerHostProbe,
    activeRun: UpdateManagerRunEntity | null,
  ): UpdateManagerOverviewDto {
    const systemManager = probe.managers.some((entry) => entry.manager === 'apt')
      ? 'apt'
      : probe.managers.some((entry) => entry.manager === 'dnf')
        ? 'dnf'
        : null;

    return {
      collectedAt: new Date().toISOString(),
      os: probe.os,
      tooling: {
        installed: probe.toolingInstalled,
        installing: activeRun?.action === 'install-tooling',
      },
      systemManager,
      managers: probe.managers.map((entry) => ({
        manager: entry.manager,
        capabilities: UPDATE_MANAGER_CAPABILITIES[entry.manager],
        pendingCount: entry.updates.length,
        securityCount: entry.updates.filter((update) => update.security).length,
        updates: entry.updates,
        held: entry.held,
        owner: entry.owner ?? null,
        listingFailed: entry.listingFailed,
        truncated: entry.truncated,
      })),
      unsupportedManagers: probe.unsupportedManagers,
      reboot: probe.reboot,
      automaticUpdates: probe.automaticUpdates,
      activeRun: activeRun ? toRunDto(activeRun) : null,
    };
  }

  /** Base protection of the manager plus the packages of other active add-ons (Docker, ClamAV) and base snaps. */
  private async protectedPackagesFor(
    subscriptionId: string,
    manager: UpdateManagerPackageManager,
  ): Promise<{ names: string[]; prefixes: string[] }> {
    const names = new Set<string>(UPDATE_MANAGER_PROTECTED_PACKAGES[manager]);
    const prefixes = new Set<string>(UPDATE_MANAGER_PROTECTED_PREFIXES[manager]);

    if (manager === 'apt' || manager === 'dnf') {
      const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);

      for (const row of rows) {
        const moduleKey =
          row.status === 'active' && row.addon?.implementationType === 'module' ? row.addon.moduleKey : null;
        const extra = moduleKey ? UPDATE_MANAGER_ADDON_PROTECTED_PACKAGES[moduleKey] : undefined;

        extra?.names.forEach((name) => names.add(name));
        extra?.prefixes.forEach((prefix) => prefixes.add(prefix));
      }
    }

    return { names: [...names], prefixes: [...prefixes] };
  }

  private async defaultAutomaticModeOf(subscriptionId: string): Promise<UpdateManagerAutomaticMode> {
    const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const row = rows.find((candidate) => candidate.addon?.moduleKey === UPDATE_MANAGER_MODULE_KEY);

    // The choice made with the order, else the live catalog add-on (admin setting).
    return (
      toAutomaticMode(row?.configSnapshot?.[UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES]) ??
      readDefaultAutomaticMode(row?.addon?.configDefaultValues ?? undefined)
    );
  }

  /** Audit entry `update_manager.<resourceType>.<action>` plus the `addon.action_performed` webhook (ids only). */
  private async recordAction(
    subscriptionId: string,
    itemId: string,
    ownerUserId: string,
    options: UpdateManagerAccessOptions,
    target: { action: string; resourceType: string; resourceId: string; manager?: string; packageCount?: number },
  ): Promise<void> {
    const event = {
      subscriptionId,
      itemId,
      addonKey: UPDATE_MANAGER_MODULE_KEY,
      moduleKey: UPDATE_MANAGER_MODULE_KEY,
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
    };

    await this.auditLog.log({
      process: `update_manager.${target.resourceType}.${target.action}`,
      level: 'info',
      message: `Update Manager: ${target.action} ${target.resourceType}${target.manager ? ` (${target.manager})` : ''}`,
      userId: ownerUserId,
      correlationId: `update-manager:${itemId}`,
      context: {
        ...event,
        manager: target.manager ?? null,
        packageCount: target.packageCount ?? 0,
        actorUserId: options.actorUserId ?? options.userId ?? null,
        asAdmin: !!options.asAdmin,
      },
    });
    this.billingNotificationPublisher.publish('addon.action_performed', event, ownerUserId);
  }

  private async runOnHost(
    item: SubscriptionItemEntity,
    command: string,
    timeoutMs: number,
    waitForSshMs = DEFAULT_SSH_WAIT_MS,
    purpose = UPDATE_MANAGER_PURPOSE,
  ): Promise<NodeExecResult> {
    if (await this.nodeExecution.usesAgent(item)) {
      return await this.nodeExecution.exec(item, command, { purpose, timeoutMs });
    }

    const host = safePublicIp(item);

    if (!host || !item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return await this.nodeExecution.exec(item, command, { purpose, timeoutMs, sshHost: host, waitForSshMs });
  }

  private async assertReachable(item: SubscriptionItemEntity): Promise<void> {
    if (await this.nodeExecution.usesAgent(item)) return;

    if (!safePublicIp(item)) {
      throw new BadRequestException('Service public IP is not available');
    }

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }
  }

  private async assertAccessWithOwner(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<{ item: SubscriptionItemEntity; ownerUserId: string }> {
    const item = await this.assertAccess(subscriptionId, itemId, options);
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    return { item, ownerUserId: subscription.userId };
  }

  /** Owner (or admin), live subscription, active Update Manager add-on, provisioned item; suspended: admins only. */
  private async assertAccess(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<SubscriptionItemEntity> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(UPDATE_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Update Manager module is not registered');
    }

    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const hasModule = activeAddons.some(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === UPDATE_MANAGER_MODULE_KEY,
    );

    if (!hasModule) {
      throw new NotFoundException('Update Manager is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return item;
  }
}

export function toRunDto(run: UpdateManagerRunEntity): UpdateManagerRunDto {
  return {
    id: run.id,
    action: run.action as UpdateManagerRunAction,
    manager: (run.manager as UpdateManagerPackageManager | null) ?? null,
    packages: Array.isArray(run.packages) ? run.packages : [],
    option: run.option ?? null,
    status: run.status as UpdateManagerRunStatus,
    exitCode: run.exitCode ?? null,
    initiator: run.asAdmin ? 'admin' : run.actorUserId ? 'customer' : 'system',
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
  };
}

/**
 * The automatic-updates mode as the module's own constant (the value ends up in a host script), or undefined for
 * anything that is not a known mode.
 */
export function toAutomaticMode(value: unknown): UpdateManagerAutomaticMode | undefined {
  return UPDATE_MANAGER_AUTOMATIC_MODES.find((mode) => mode === value);
}

export function readDefaultAutomaticMode(
  config: Record<string, unknown> | undefined | null,
): UpdateManagerAutomaticMode {
  const raw = config?.[UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES];
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';

  return (UPDATE_MANAGER_AUTOMATIC_MODES as readonly string[]).includes(value)
    ? (value as UpdateManagerAutomaticMode)
    : DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE;
}

/** Admin booleans: `true`, `1` or `yes` (any case); everything else is false. */
export function parseConfigBoolean(value: unknown): boolean {
  return ['true', '1', 'yes'].includes(
    String(value ?? '')
      .trim()
      .toLowerCase(),
  );
}

export function isProtected(
  name: string,
  protectedPackages: { names: readonly string[]; prefixes: readonly string[] },
): boolean {
  return protectedPackages.names.includes(name) || protectedPackages.prefixes.some((prefix) => name.startsWith(prefix));
}

function resourceTypeOf(action: RunRequest['action']): string {
  switch (action) {
    case 'automatic-updates':
      return 'automatic_updates';
    case 'install-tooling':
    case 'uninstall-tooling':
      return 'tooling';
    default:
      return 'packages';
  }
}

/** Audit / webhook action: tooling `install` / `uninstall`, automatic updates `set`, package actions as they are. */
function auditActionOf(action: RunRequest['action']): string {
  switch (action) {
    case 'install-tooling':
      return 'install';
    case 'uninstall-tooling':
      return 'uninstall';
    case 'automatic-updates':
      return 'set';
    default:
      return action;
  }
}

function setupPurpose(action: RunRequest['action']): string {
  return action === 'install-tooling' || action === 'uninstall-tooling'
    ? UPDATE_MANAGER_SETUP_PURPOSE
    : UPDATE_MANAGER_PURPOSE;
}

/** Only literal IPv4/IPv6 hosts (blocks hostnames / shell metacharacters if a snapshot is poisoned). */
function safePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string | null {
  const ip = item.serverInfoSnapshot?.['publicIp'];
  const trimmed = typeof ip === 'string' ? ip.trim() : '';

  return trimmed && isIP(trimmed) !== 0 ? trimmed : null;
}

function firstLine(text: string | undefined): string {
  return (
    (text ?? '')
      .split('\n')
      .find((line) => line.trim())
      ?.trim()
      .slice(0, 300) ?? ''
  );
}

function tailBytes(text: string, bytes: number): string {
  const buffer = Buffer.from(text, 'utf-8');

  return buffer.length <= bytes ? text : buffer.subarray(buffer.length - bytes).toString('utf-8');
}
