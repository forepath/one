import type { MetricChart, MetricQuery } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, HttpException, Injectable, Logger, Optional } from '@nestjs/common';

import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { AddonMetricSamplesRepository } from '../../../metrics/addon-metric-samples.repository';
import { chartsFromSamples } from '../../../metrics/service-metrics.service';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import {
  NETWORK_IPS_BUSY_CODE,
  NETWORK_IPS_CHART_BLOCKED,
  NETWORK_IPS_CHART_EVENTS,
  NETWORK_IPS_NOT_ENABLED_CODE,
  NETWORK_IPS_PRESET_CODE,
  NETWORK_IPS_PROTECTED_ADDRESS_CODE,
  NETWORK_NOTICE_IPS_FAILED,
  NETWORK_NOTICE_IPS_INACTIVE,
  type NetworkIpsMode,
} from '../constants/network-ips.constants';
import {
  NETWORK_CHANGE_RUNNING_CODE,
  NETWORK_MANAGER_MODULE_KEY,
  NETWORK_MANAGER_SETUP_PURPOSE,
} from '../constants/network-manager.constants';
import type { NetworkPresetIssue } from '../constants/network-presets.constants';
import type { NetworkIpsBlockResultDto, NetworkIpsSettingsDto, NetworkIpsStateDto } from '../dto/network-ips.dto';
import type { NetworkChangeResultDto } from '../dto/network-manager.dto';
import type { NetworkManagerIpsEntity } from '../entities/network-manager-ips.entity';
import type { NetworkManagerPresetAssignmentEntity } from '../entities/network-manager-preset-assignment.entity';
import { NetworkManagerIpsRepository } from '../repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../repositories/network-manager-presets.repository';
import {
  builtinIpsRanges,
  defaultIpsConfig,
  effectiveIpsConfig,
  normalizeBlockAddress,
  normalizeIpsConfig,
  protectedIpsRange,
  type NetworkIpsConfig,
} from '../utils/network-ips-config.utils';
import {
  buildIpsBlockScript,
  buildIpsFiles,
  buildIpsInstallScript,
  buildIpsUnblockScript,
  buildIpsUninstallScript,
  ipsApplyCommands,
  ipsFilesHash,
  ipsProtectionAvailable,
  NETWORK_IPS_ACTION_MARKER,
  NETWORK_IPS_DETECT_SCRIPT,
  NETWORK_IPS_READY_MARKER,
  NETWORK_IPS_REMOVED_MARKER,
  parseIpsHostState,
  type IpsHostState,
} from '../utils/network-ips-scripts.utils';
import type { NetworkHostState } from '../utils/network-manager-overview.utils';
import { isMarkerPresent, type NetworkChangeFile } from '../utils/network-manager-scripts.utils';
import { hostTunnels } from '../utils/network-manager-tunnels.utils';
import { isFirewallPresetSpec, type NetworkPresetSpec } from '../utils/network-presets.utils';

import { NetworkManagerHostService } from './network-manager-host.service';
import {
  EMPTY_PLAN,
  NetworkManagerService,
  resolveNetworkManagerConfig,
  unwrap,
  type NetworkAccessOptions,
  type NetworkTarget,
} from './network-manager.service';

const DETECT_TIMEOUT_MS = 60_000;
const ACTION_TIMEOUT_MS = 60_000;
const REMOVE_TIMEOUT_MS = 40 * 60_000;

/** Time for the installation, and before it for the server to answer. */
export interface IpsSetupLimits {
  installMs: number;
  reachableMs: number;
}
const SETUP_LIMITS: IpsSetupLimits = { installMs: 40 * 60_000, reachableMs: 10 * 60_000 };

/**
 * Rollout of a provided preset: a server takes one of the few places the customers share. An installation takes one to
 * three minutes; the rest is for the package lock of other add-ons.
 */
export const SHARED_SETUP_LIMITS: IpsSetupLimits = { installMs: 15 * 60_000, reachableMs: 3 * 60_000 };
const HEARTBEAT_MS = 60_000;
/** An install or removal without a sign of life for this long lost its process (API restart). */
const STALE_RUN_MS = 5 * 60_000;
/** A repair that failed is not tried again at every collection. */
const REPAIR_PAUSE_MS = 6 * 3_600_000;
const BUSY_RETRIES = 12;
const BUSY_RETRY_MS = 10_000;
/** Decabill addresses remembered per server (they change when the API moves). */
const MAX_SOURCES = 5;
const CHART_TITLES = {
  [NETWORK_IPS_CHART_BLOCKED]: 'Blocked addresses',
  [NETWORK_IPS_CHART_EVENTS]: 'Attacks',
};
const SERIES = {
  current: { key: 'current', label: 'Blocked now' },
  attempts: { key: 'attempts', label: 'Failed attempts' },
  blocks: { key: 'blocks', label: 'New blocks' },
};
/** Charts shown empty until the first collection with IDS / IPS. */
const PENDING_CHARTS: MetricChart[] = [
  {
    key: NETWORK_IPS_CHART_BLOCKED,
    title: CHART_TITLES[NETWORK_IPS_CHART_BLOCKED],
    unit: 'count',
    series: [{ ...SERIES.current, points: [] }],
  },
  {
    key: NETWORK_IPS_CHART_EVENTS,
    title: CHART_TITLES[NETWORK_IPS_CHART_EVENTS],
    unit: 'count',
    series: [
      { ...SERIES.attempts, points: [] },
      { ...SERIES.blocks, points: [] },
    ],
  },
];

/** What applies on one service: its own settings, or the ones of its preset. */
interface EffectiveConfig {
  config: NetworkIpsConfig;
  assignment: NetworkManagerPresetAssignmentEntity | null;
}

/**
 * IDS / IPS of a service: Fail2Ban with Decabill's own jails, blocking in an own nftables table. Off until it is
 * enabled; an existing Fail2Ban setup keeps its jails. Configuration changes run through the change pipeline of the
 * add-on (confirmation and automatic rollback). Blocked addresses are read from the server and never stored.
 */
@Injectable()
export class NetworkManagerIpsService {
  private readonly logger = new Logger(NetworkManagerIpsService.name);
  private readonly repairPausedUntil = new Map<string, number>();

  constructor(
    private readonly network: NetworkManagerService,
    private readonly host: NetworkManagerHostService,
    private readonly ipsRepository: NetworkManagerIpsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly samplesRepository: AddonMetricSamplesRepository,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

  async getState(subscriptionId: string, itemId: string, options: NetworkAccessOptions): Promise<NetworkIpsStateDto> {
    const target = await this.network.target(subscriptionId, itemId, options, 'read');
    const row = await this.currentRow(itemId);
    const { config, assignment } = await this.effectiveConfig(itemId, row);
    const preset = assignment ? await this.presetsRepository.findById(assignment.presetId) : null;
    const access = resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues);
    const state: NetworkIpsStateDto = {
      status: row?.status ?? 'off',
      error: row?.error ?? null,
      readOnly: !options.asAdmin && access.customerAccess === 'read',
      mode: config.mode,
      protections: config.protections.map((protection) => ({ ...protection, available: null })),
      allowlist: row?.config.allowlist ?? [],
      presetAllowlist:
        preset && !isFirewallPresetSpec(preset.spec)
          ? config.allowlist.filter((entry) => !row?.config.allowlist.includes(entry))
          : [],
      builtinAllowlist: [],
      preset: assignment && preset ? { assignmentId: assignment.id, presetId: preset.id, name: preset.name } : null,
      live: null,
    };

    if (state.status !== 'active') return state;

    try {
      const [ips, network] = await Promise.all([this.detect(target.item), this.host.detect(target.item)]);

      return {
        ...state,
        protections: state.protections.map((protection) => ({
          ...protection,
          available: ipsProtectionAvailable(protection.key, ips.services),
        })),
        builtinAllowlist: builtinIpsRanges(network, knownSources(ips)),
        live: {
          running: ips.active && ips.tableLoaded,
          version: ips.version,
          foreignJails: ips.foreignJails,
          blockedCount: ips.jails.reduce((sum, jail) => sum + jail.currentlyBlocked, 0),
          blocked: ips.blocked,
        },
      };
    } catch (error: unknown) {
      this.logger.warn(`IDS / IPS state of item ${itemId} not available: ${errorMessage(error)}`);

      return state;
    }
  }

  /** Installs and starts IDS / IPS in the background. */
  async enable(
    subscriptionId: string,
    itemId: string,
    input: { mode?: NetworkIpsMode },
    options: NetworkAccessOptions,
  ): Promise<{ started: boolean }> {
    const target = await this.network.target(subscriptionId, itemId, options, 'write');
    const row = await this.ipsRepository.ensure(itemId, subscriptionId);

    if (row.status === 'active') throw new ConflictException('IDS / IPS is already on');

    const runId = await this.begin(itemId, ['off', 'failed'], 'installing');

    if (!runId) throw busy();

    if (input.mode) await this.ipsRepository.saveConfig(itemId, { ...row.config, mode: input.mode });

    await this.network.audit(target, options, { action: 'enable', resourceType: 'ips', resourceId: itemId });
    this.inBackground(this.setup(target, options, runId));

    return { started: true };
  }

  /** Removes Decabill's jails, blocks and files, and Fail2Ban when Decabill installed it (background). */
  async disable(subscriptionId: string, itemId: string, options: NetworkAccessOptions): Promise<{ started: boolean }> {
    const target = await this.network.target(subscriptionId, itemId, options, 'write');
    // Not during a change: it (or its rollback) would bring the files back after the removal.
    const runId = await this.network.whileIdle(itemId, async () => {
      const started = await this.begin(itemId, ['active', 'failed'], 'removing');

      if (!started) {
        if ((await this.ipsRepository.findByItemId(itemId))?.status === 'removing') throw busy();

        throw notEnabled();
      }

      // The settings of a preset end with it: the service keeps its own ones for the next time.
      for (const assignment of await this.assignmentsRepository.findByItemId(itemId, 'ips')) {
        await this.assignmentsRepository.delete(assignment.id);
      }

      return started;
    });

    await this.network.audit(target, options, { action: 'disable', resourceType: 'ips', resourceId: itemId });
    this.inBackground(this.removeFromHost(target.item, runId));

    return { started: true };
  }

  async updateSettings(
    subscriptionId: string,
    itemId: string,
    input: NetworkIpsSettingsDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    await this.network.target(subscriptionId, itemId, options, 'write');

    const row = await this.activeRow(itemId);
    const { assignment } = await this.effectiveConfig(itemId, row);

    if (assignment && (input.mode !== undefined || input.protections !== undefined)) {
      throw new ConflictException({
        message: 'Mode and protections come from the preset of this service',
        code: NETWORK_IPS_PRESET_CODE,
      });
    }

    const own = unwrap(normalizeIpsConfig(input, row.config));
    const config = assignment
      ? effectiveIpsConfig(ipsSpec(assignment.appliedSpec), assignment.overrides, own.allowlist)
      : own;
    const result = await this.apply(subscriptionId, itemId, options, config, {
      onApplied: () => this.ipsRepository.saveConfig(itemId, own),
    });

    // Without a difference on the server (a protection whose server is missing) the settings are saved all the same.
    if (result.changeId === null) await this.ipsRepository.saveConfig(itemId, own);

    return { changeId: result.changeId ?? '', status: result.status };
  }

  async block(
    subscriptionId: string,
    itemId: string,
    rawAddress: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkIpsBlockResultDto> {
    const target = await this.network.target(subscriptionId, itemId, options, 'write');
    const address = unwrap(normalizeBlockAddress(rawAddress));
    const row = await this.activeRow(itemId);
    const { config } = await this.effectiveConfig(itemId, row);
    let ips: IpsHostState;
    let network: NetworkHostState;

    try {
      [ips, network] = await Promise.all([this.detect(target.item), this.host.detect(target.item)]);
    } catch {
      throw new ConflictException('The server could not be reached');
    }

    const ranges = [...builtinIpsRanges(network, knownSources(ips)).map((range) => range.value), ...config.allowlist];

    if (protectedIpsRange(address, ranges)) {
      throw new BadRequestException({
        message: 'This address cannot be blocked: it is on the allowlist or needed to reach the server',
        code: NETWORK_IPS_PROTECTED_ADDRESS_CODE,
      });
    }

    await this.runAction(target.item, buildIpsBlockScript(address));
    // The address itself stays out of the audit trail and the webhook.
    await this.network.audit(target, options, { action: 'block', resourceType: 'ips_address', resourceId: itemId });

    return { address };
  }

  async unblock(
    subscriptionId: string,
    itemId: string,
    rawAddress: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkIpsBlockResultDto> {
    const target = await this.network.target(subscriptionId, itemId, options, 'write');
    const address = unwrap(normalizeBlockAddress(rawAddress));

    await this.activeRow(itemId);
    await this.runAction(target.item, buildIpsUnblockScript(address));
    await this.network.audit(target, options, { action: 'unblock', resourceType: 'ips_address', resourceId: itemId });

    return { address };
  }

  // ---- presets ----

  /**
   * Applies the settings of a preset (background work or a confirmed request): switches IDS / IPS on when it is off.
   * Returns the protections without a server on this host. Throws when the change did not stay. `check` runs before the
   * server is touched, for a configuration change under its lock.
   */
  async applyPreset(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    spec: NetworkPresetSpec,
    overrides: Readonly<Record<string, boolean>>,
    extra: { check?: () => Promise<void>; limits?: IpsSetupLimits } = {},
  ): Promise<NetworkPresetIssue[]> {
    const target = await this.network.target(subscriptionId, itemId, options, 'internal');
    const row = await this.ipsRepository.ensure(itemId, subscriptionId);
    const config = effectiveIpsConfig(ipsSpec(spec), overrides, row.config.allowlist);

    if (row.status !== 'active') {
      const runId = await this.network.whileIdle(itemId, async () => {
        const started = await this.begin(itemId, ['off', 'failed'], 'installing');

        if (!started) throw busy();

        try {
          await extra.check?.();
        } catch (error: unknown) {
          await this.ipsRepository.finishRun(itemId, started, row.status === 'off' ? 'off' : 'failed', row.error);

          throw error;
        }

        return started;
      });
      const { outcome, error } = await this.setup(target, options, runId, { preset: config, limits: extra.limits });

      // Another process goes on with the installation.
      if (outcome === 'lost') throw busy();

      // The original error: a busy server is tried again and is no failure.
      if (outcome === 'failed')
        throw error instanceof HttpException ? error : new ConflictException(errorMessage(error));
    } else {
      const { status } = await this.apply(subscriptionId, itemId, options, config, {
        access: 'internal',
        ...(extra.check ? { check: extra.check } : {}),
      });

      if (status !== 'applied') throw new ConflictException('The change was not confirmed and is rolled back');
    }

    const { services } = await this.detect(target.item);

    return config.protections
      .filter((protection) => protection.enabled && !ipsProtectionAvailable(protection.key, services))
      .map((protection) => ({ ref: protection.key, code: 'service_missing' }));
  }

  /** Refuses while IDS / IPS is being set up or removed. */
  async assertIdle(itemId: string): Promise<void> {
    const status = (await this.currentRow(itemId))?.status;

    if (status === 'installing' || status === 'removing') throw busy();
  }

  /** Detached: the service keeps the settings the preset had there. */
  async keepPresetSettings(itemId: string, assignment: NetworkManagerPresetAssignmentEntity): Promise<void> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (row && assignment.appliedSpec) {
      await this.ipsRepository.saveConfig(
        itemId,
        effectiveIpsConfig(ipsSpec(assignment.appliedSpec), assignment.overrides, row.config.allowlist),
      );
    }
  }

  // ---- job, metrics, teardown ----

  /**
   * Collect job: chart samples, and a repair when the server lost the configuration (someone removed the table or the
   * files, Fail2Ban stopped, or the networks that must never be blocked changed).
   */
  async collectItem(item: SubscriptionItemEntity, network: NetworkHostState): Promise<void> {
    const row = await this.currentRow(item.id);

    if (row?.status !== 'active') return;

    let ips = await this.detect(item);
    const { config } = await this.effectiveConfig(item.id, row);

    if (
      !this.isIntact(ips, await this.render(item.id, config, network, ips)) &&
      (this.repairPausedUntil.get(item.id) ?? 0) < Date.now()
    ) {
      try {
        await this.apply(item.subscriptionId, item.id, {}, config, { access: 'internal', repair: true });
        this.repairPausedUntil.delete(item.id);
        ips = await this.detect(item);
      } catch (error: unknown) {
        this.repairPausedUntil.set(item.id, Date.now() + REPAIR_PAUSE_MS);
        this.logger.warn(`IDS / IPS of item ${item.id} could not be repaired: ${errorMessage(error)}`);
      }
    }

    // Switched off meanwhile.
    if ((await this.ipsRepository.findByItemId(item.id))?.status !== 'active') return;

    this.reportRunning(item, ips.active && ips.tableLoaded);
    await this.storeSamples(item, row, ips);
  }

  async getMetrics(subscriptionId: string, itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (!row || row.subscriptionId !== subscriptionId || row.status === 'off') return [];

    const moduleRow = await this.moduleRow(subscriptionId);

    if (!moduleRow) return [];

    const samples = (await this.samplesRepository.findInWindow(moduleRow.id, query.from, query.to)).filter(
      (sample) => sample.itemId === itemId,
    );

    return samples.length > 0 ? chartsFromSamples(samples) : PENDING_CHARTS;
  }

  /**
   * Subscription end: the rows go (the server is deleted). Deactivation: presets are detached; IDS / IPS stays on the
   * server like the firewall does, unless the add-on removes its tooling.
   */
  async teardown(params: {
    subscriptionId: string;
    itemId?: string;
    reason?: 'deactivation' | 'subscription-teardown';
    configDefaults?: Record<string, string> | null;
  }): Promise<void> {
    if (params.reason === 'subscription-teardown') {
      await this.ipsRepository.deleteBySubscriptionId(params.subscriptionId);

      return;
    }

    if (!params.itemId) return;

    for (const assignment of await this.assignmentsRepository.findByItemId(params.itemId)) {
      if (assignment.kind === 'ips') await this.keepPresetSettings(params.itemId, assignment);

      await this.assignmentsRepository.delete(assignment.id);
    }

    if (!resolveNetworkManagerConfig(params.configDefaults).uninstallOnDeactivation) return;

    if (await this.ipsRepository.requestRemoval(params.itemId)) {
      await this.startRequestedRemoval(params.itemId, params.subscriptionId);
    }
  }

  /** The add-on was activated again: a removal that has not started yet is dropped. */
  async cancelRemoval(itemId: string): Promise<void> {
    await this.ipsRepository.clearRemoval(itemId);
  }

  /** Job: removals of ended add-ons that had to wait for a change or an installation, or lost their process. */
  async resumeRemovals(): Promise<void> {
    for (const row of await this.ipsRepository.findRemovalRequested()) {
      await this.startRequestedRemoval(row.itemId, row.subscriptionId);
    }
  }

  // ---- internals ----

  /** Never throws: what cannot start now is tried again by the job. */
  private async startRequestedRemoval(itemId: string, subscriptionId: string): Promise<void> {
    try {
      const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);
      const runId = item
        ? await this.network.whileIdle(itemId, () => this.begin(itemId, ['active', 'failed'], 'removing'))
        : null;

      if (item && runId) this.inBackground(this.removeFromHost(item, runId));
    } catch (error: unknown) {
      this.logger.log(`IDS / IPS removal of item ${itemId} waits: ${errorMessage(error)}`);
    }
  }

  /**
   * Background part of enabling: never throws, the outcome is also the status of the row; `lost` when another process took the
   * run over (this one had no connection to the database for minutes).
   */
  private async setup(
    target: NetworkTarget,
    options: NetworkAccessOptions,
    runId: string,
    { preset, limits = SETUP_LIMITS }: { preset?: NetworkIpsConfig; limits?: IpsSetupLimits } = {},
  ): Promise<{ outcome: 'active' | 'failed' | 'lost'; error?: unknown }> {
    const { item } = target;
    const stopHeartbeat = this.startHeartbeat(item.id, runId);

    try {
      const installed = await this.host.run(item, buildIpsInstallScript(), {
        timeoutMs: limits.installMs,
        purpose: NETWORK_MANAGER_SETUP_PURPOSE,
        mode: 'durable',
        waitForSshMs: limits.reachableMs,
      });

      if (installed.code !== 0 || !isMarkerPresent(installed.stdout, NETWORK_IPS_READY_MARKER)) {
        throw new Error('Fail2Ban could not be installed on the server');
      }

      if (!(await this.ipsRepository.beat(item.id, runId))) return this.lostRun(item.id);

      const config = preset ?? (await this.ipsRepository.findByItemId(item.id))?.config ?? defaultIpsConfig();
      const { status } = await this.apply(item.subscriptionId, item.id, options, config, {
        access: 'internal',
        waitWhileBusy: true,
        runId,
      });

      if (status !== 'applied') throw new Error('The change was not confirmed and is rolled back');

      if (!(await this.ipsRepository.finishRun(item.id, runId, 'active'))) return this.lostRun(item.id);

      await this.ipsRepository.saveCounters(item.id, null);
      this.repairPausedUntil.delete(item.id);
      this.notifier(item)?.resolve?.({ code: NETWORK_NOTICE_IPS_FAILED });
    } catch (error: unknown) {
      this.logger.warn(`IDS / IPS setup of item ${item.id} failed: ${errorMessage(error)}`);

      if (!(await this.ipsRepository.finishRun(item.id, runId, 'failed', errorMessage(error)))) {
        return this.lostRun(item.id);
      }

      // The rollout of the preset tries it again.
      if (preset && isBusy(error)) return { outcome: 'failed', error };

      this.notifier(item)?.({
        code: NETWORK_NOTICE_IPS_FAILED,
        severity: 'warning',
        defaultMessage: {
          en: 'IDS / IPS could not be set up on the server.',
          de: 'IDS / IPS konnte auf dem Server nicht eingerichtet werden.',
        },
      });

      return { outcome: 'failed', error };
    } finally {
      stopHeartbeat();
    }

    return { outcome: 'active' };
  }

  private lostRun(itemId: string): { outcome: 'lost' } {
    this.logger.warn(`IDS / IPS run of item ${itemId} was taken over by another process`);

    return { outcome: 'lost' };
  }

  private startHeartbeat(itemId: string, runId: string): () => void {
    const timer = setInterval(() => {
      this.ipsRepository
        .beat(itemId, runId)
        .catch((error: unknown) =>
          this.logger.warn(`IDS / IPS heartbeat of item ${itemId} failed: ${errorMessage(error)}`),
        );
    }, HEARTBEAT_MS);

    timer.unref();

    return () => clearInterval(timer);
  }

  private async removeFromHost(item: SubscriptionItemEntity, runId: string): Promise<void> {
    const stopHeartbeat = this.startHeartbeat(item.id, runId);

    try {
      const result = await this.host.run(item, buildIpsUninstallScript(), {
        timeoutMs: REMOVE_TIMEOUT_MS,
        purpose: NETWORK_MANAGER_SETUP_PURPOSE,
        mode: 'durable',
      });

      if (result.code !== 0 || !isMarkerPresent(result.stdout, NETWORK_IPS_REMOVED_MARKER)) {
        throw new Error('IDS / IPS could not be removed from the server');
      }

      if (!(await this.ipsRepository.finishRun(item.id, runId, 'off'))) {
        this.lostRun(item.id);

        return;
      }

      await this.ipsRepository.clearRemoval(item.id);

      this.notifier(item)?.resolve?.({ code: NETWORK_NOTICE_IPS_FAILED });
      this.notifier(item)?.resolve?.({ code: NETWORK_NOTICE_IPS_INACTIVE });
    } catch (error: unknown) {
      this.logger.warn(`IDS / IPS removal of item ${item.id} failed: ${errorMessage(error)}`);

      if (await this.ipsRepository.finishRun(item.id, runId, 'failed', errorMessage(error))) {
        await this.ipsRepository.clearRemoval(item.id);
      }
    } finally {
      stopHeartbeat();
    }
  }

  /** One configuration change through the pipeline; without a difference on the server nothing runs. */
  private async apply(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    config: NetworkIpsConfig,
    extra: {
      access?: 'write' | 'internal';
      repair?: boolean;
      waitWhileBusy?: boolean;
      check?: () => Promise<void>;
      /** Installation this change belongs to. */
      runId?: string;
      onApplied?: () => Promise<void>;
    } = {},
  ): ReturnType<NetworkManagerService['change']> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.network.change(
          subscriptionId,
          itemId,
          options,
          async (target, network) => {
            await extra.check?.();

            const ips = await this.detect(target.item);
            const files = await this.render(itemId, config, network, ips);

            // Last, right before the change: a removal may have started since the request.
            await this.assertMayChange(itemId, extra.runId);

            if (this.isIntact(ips, files)) return { ...EMPTY_PLAN, noop: true };

            return {
              kind: extra.repair ? 'ips.repair' : 'ips.update',
              details: {
                mode: config.mode,
                protections: config.protections.filter((protection) => protection.enabled).map(({ key }) => key),
              },
              files,
              ...ipsApplyCommands(),
              audit: { action: extra.repair ? 'repair' : 'update', resourceType: 'ips', resourceId: itemId },
              ...(extra.onApplied ? { onApplied: extra.onApplied } : {}),
            };
          },
          extra.access,
        );
      } catch (error: unknown) {
        if (!extra.waitWhileBusy || attempt >= BUSY_RETRIES || !isBusy(error)) throw error;

        await delay(BUSY_RETRY_MS);
      }
    }
  }

  /** Only while IDS / IPS is on, or for the installation in progress itself. */
  private async assertMayChange(itemId: string, runId: string | undefined): Promise<void> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (row?.status === 'active' || (runId && row?.runId === runId)) return;

    throw row?.status === 'installing' || row?.status === 'removing' ? busy() : notEnabled();
  }

  private async render(
    itemId: string,
    config: NetworkIpsConfig,
    network: NetworkHostState,
    ips: IpsHostState,
  ): Promise<NetworkChangeFile[]> {
    const sources = knownSources(ips);
    const ranges = new Set([...builtinIpsRanges(network, sources).map((range) => range.value), ...config.allowlist]);

    return buildIpsFiles({
      config,
      ignoreRanges: [...ranges].sort(),
      sources,
      services: ips.services,
      ownInstall: ips.ownInstall,
      tunnels: await hostTunnels(itemId),
    });
  }

  private isIntact(ips: IpsHostState, files: readonly NetworkChangeFile[]): boolean {
    return ips.active && ips.tableLoaded && ips.hash !== null && ips.hash === ipsFilesHash(files);
  }

  private async detect(item: SubscriptionItemEntity): Promise<IpsHostState> {
    const result = await this.host.run(item, NETWORK_IPS_DETECT_SCRIPT, { timeoutMs: DETECT_TIMEOUT_MS });

    if (!(result.stdout ?? '').includes('@@end')) throw new Error('IDS / IPS detection failed');

    return parseIpsHostState(result.stdout ?? '');
  }

  private async runAction(item: SubscriptionItemEntity, script: string): Promise<void> {
    let done = false;

    try {
      const result = await this.host.run(item, script, { timeoutMs: ACTION_TIMEOUT_MS });

      done = isMarkerPresent(result.stdout, NETWORK_IPS_ACTION_MARKER);
    } catch {
      throw new ConflictException('The server could not be reached');
    }

    if (!done) throw new ConflictException('The change could not be applied on the server');
  }

  private async effectiveConfig(itemId: string, row: NetworkManagerIpsEntity | null): Promise<EffectiveConfig> {
    const assignment =
      (await this.assignmentsRepository.findByItemId(itemId, 'ips')).find((candidate) => candidate.appliedSpec) ?? null;
    const own = row?.config ?? defaultIpsConfig();

    return {
      assignment,
      config: assignment
        ? effectiveIpsConfig(ipsSpec(assignment.appliedSpec), assignment.overrides, own.allowlist)
        : own,
    };
  }

  /** The row; an install or removal that lost its process counts as failed. */
  private async currentRow(itemId: string): Promise<NetworkManagerIpsEntity | null> {
    const row = await this.ipsRepository.findByItemId(itemId);
    const staleBefore = new Date(Date.now() - STALE_RUN_MS);

    if (
      row &&
      (row.status === 'installing' || row.status === 'removing') &&
      (row.heartbeatAt ?? row.statusChangedAt) < staleBefore
    ) {
      await this.ipsRepository.expireRun(itemId, staleBefore, 'The last run did not finish');

      return await this.ipsRepository.findByItemId(itemId);
    }

    return row;
  }

  private async activeRow(itemId: string): Promise<NetworkManagerIpsEntity> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (row?.status !== 'active') throw notEnabled();

    return row;
  }

  /** Id of the started run; null when the status does not allow it. A run that lost its process is taken over. */
  private async begin(
    itemId: string,
    from: Parameters<NetworkManagerIpsRepository['beginRun']>[1],
    status: 'installing' | 'removing',
  ): Promise<string | null> {
    await this.currentRow(itemId);

    return await this.ipsRepository.beginRun(itemId, from, status);
  }

  private reportRunning(item: SubscriptionItemEntity, running: boolean): void {
    const notify = this.notifier(item);

    if (running) {
      notify?.resolve?.({
        code: NETWORK_NOTICE_IPS_INACTIVE,
        recovery: {
          defaultMessage: { en: 'IDS / IPS is running again.', de: 'IDS / IPS läuft wieder.' },
        },
      });

      return;
    }

    notify?.({
      code: NETWORK_NOTICE_IPS_INACTIVE,
      severity: 'danger',
      defaultMessage: {
        en: 'IDS / IPS is not running on the server.',
        de: 'IDS / IPS läuft auf dem Server nicht.',
      },
    });
  }

  /** Counts only. New attempts and blocks need two collections without a restart in between. */
  private async storeSamples(
    item: SubscriptionItemEntity,
    row: NetworkManagerIpsEntity,
    ips: IpsHostState,
  ): Promise<void> {
    const moduleRow = await this.moduleRow(item.subscriptionId);

    if (!moduleRow || !ips.active) return;

    const total = (field: 'totalFailed' | 'totalBlocked' | 'currentlyBlocked') =>
      ips.jails.reduce((sum, jail) => sum + jail[field], 0);
    const counters = { epoch: ips.epoch, hash: ips.hash, failed: total('totalFailed'), blocked: total('totalBlocked') };
    const previous = row.counters;
    const comparable =
      !!previous &&
      previous.epoch === counters.epoch &&
      previous.hash === counters.hash &&
      previous.failed <= counters.failed &&
      previous.blocked <= counters.blocked;
    const base = {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
      subscriptionAddonId: moduleRow.id,
      collectedAt: new Date(),
      unit: 'count' as const,
    };
    const sample = (chartKey: keyof typeof CHART_TITLES, series: { key: string; label: string }, value: number) => ({
      ...base,
      chartKey,
      chartTitle: CHART_TITLES[chartKey],
      seriesKey: series.key,
      seriesLabel: series.label,
      value,
    });

    await this.samplesRepository.insertMany([
      sample(NETWORK_IPS_CHART_BLOCKED, SERIES.current, total('currentlyBlocked')),
      sample(NETWORK_IPS_CHART_EVENTS, SERIES.attempts, comparable ? counters.failed - previous.failed : 0),
      sample(NETWORK_IPS_CHART_EVENTS, SERIES.blocks, comparable ? counters.blocked - previous.blocked : 0),
    ]);
    await this.ipsRepository.saveCounters(item.id, counters);
  }

  private async moduleRow(subscriptionId: string): Promise<SubscriptionAddonEntity | null> {
    return (
      (await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId)).find(
        (row) => row.status === 'active' && row.addon?.moduleKey === NETWORK_MANAGER_MODULE_KEY,
      ) ?? null
    );
  }

  private notifier(item: SubscriptionItemEntity) {
    return this.notificationSink?.forModule(NETWORK_MANAGER_MODULE_KEY, {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
    });
  }

  private inBackground(work: Promise<unknown>): void {
    void work.catch((error: unknown) => this.logger.warn(`IDS / IPS background work failed: ${errorMessage(error)}`));
  }
}

/** Addresses Decabill connects from: the remembered ones and the current one. */
function knownSources(ips: Pick<IpsHostState, 'source' | 'sources'>): string[] {
  return ips.source && !ips.sources.includes(ips.source)
    ? [...ips.sources, ips.source].slice(-MAX_SOURCES)
    : ips.sources;
}

function ipsSpec(spec: NetworkPresetSpec | null): NetworkIpsConfig {
  if (!spec || isFirewallPresetSpec(spec)) throw new Error('Not an IDS / IPS preset');

  return spec;
}

function notEnabled(): ConflictException {
  return new ConflictException({
    message: 'IDS / IPS is not enabled for this service',
    code: NETWORK_IPS_NOT_ENABLED_CODE,
  });
}

function busy(): ConflictException {
  return new ConflictException({ message: 'IDS / IPS is being set up or removed', code: NETWORK_IPS_BUSY_CODE });
}

/** Another change runs, or a previous one still waits for its rollback. */
export function isBusy(error: unknown): boolean {
  return conflictCode(error) === NETWORK_CHANGE_RUNNING_CODE;
}

/** IDS / IPS is being set up or removed by another request or process. */
export function isIpsBusy(error: unknown): boolean {
  return conflictCode(error) === NETWORK_IPS_BUSY_CODE;
}

function conflictCode(error: unknown): unknown {
  const body = error instanceof ConflictException ? error.getResponse() : null;

  return body && typeof body === 'object' ? (body as { code?: unknown }).code : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
