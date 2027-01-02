import { type NetworkChangeFile, type NetworkHostState, resolvePublicIp } from '@decabill/network-manager-api';
import {
  NODE_EXECUTION,
  type NodeExecResult,
  type NodeExecutionApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import { NETWORK_DETECT_SCRIPT } from '../constants/network-detect.constants';
import { NETWORK_MANAGER_PURPOSE, NETWORK_MANAGER_SETUP_PURPOSE } from '../constants/network-manager.constants';
import {
  NETWORK_CHANGE_APPLIED_MARKER,
  NETWORK_CHANGE_BUSY_MARKER,
  NETWORK_CHANGE_CONFIRMED_MARKER,
  NETWORK_CHANGE_FAILED_MARKER,
  NETWORK_CHANGE_ROLLED_BACK_MARKER,
  NETWORK_RECOVER_NOW_SCRIPT,
  NETWORK_TOOLING_READY_MARKER,
  NETWORK_TOOLING_REMOVED_MARKER,
} from '../constants/network-scripts.constants';
import type { NetworkHostChangeOutcome } from '../types/network-manager.types';
import { delay } from '../utils/concurrency.utils';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';
import {
  buildNetworkChangeScript,
  buildNetworkConfirmScript,
  buildNetworkDirectChangeScript,
  buildNetworkMarkerCleanupScript,
  changeFailureMessage,
  parseRecoveredChangeIds,
} from '../utils/network-change-scripts.utils';
import { errorMessage } from '../utils/network-errors.utils';
import {
  buildNetworkInstallScript,
  buildNetworkUninstallScript,
  isMarkerPresent,
} from '../utils/network-tooling-scripts.utils';

import { NetworkManagerOwnersService } from './network-manager-owners.service';

const DETECT_TIMEOUT_MS = 60_000;
const CHANGE_TIMEOUT_MS = 180_000;
const CONFIRM_TIMEOUT_MS = 90_000;
/** Settle time between applying a change and the confirmation through a new connection. */
const CONFIRM_DELAY_MS = 2_000;
const REACHABLE_TIMEOUT_MS = 10 * 60_000;
const INSTALL_TIMEOUT_MS = 20 * 60_000;
const SSH_WAIT_MS = 60_000;

/**
 * Host side of the Network Manager: one way to run its scripts (node agent first, SSH as fallback, through
 * NodeExecutionService), the read-only detection, the commit-confirm change runner and the tooling install.
 */
@Injectable()
export class NetworkManagerHostService {
  private readonly logger = new Logger(NetworkManagerHostService.name);
  /** Tooling installs / uninstalls in progress (per process), awaitable by dependents (module readiness). */
  private readonly toolingRuns = new Map<string, { kind: 'install' | 'uninstall'; promise: Promise<void> }>();
  /** Last failed install per item (cleared by the next install start or success). */
  private readonly toolingFailures = new Map<string, { at: Date; message: string }>();
  /** Items with a change in progress (per process): one change at a time per server. */
  private readonly changeBusy = new Set<string>();

  constructor(
    @Inject(NODE_EXECUTION) private readonly nodes: NodeExecutionApi,
    private readonly owners: NetworkManagerOwnersService,
  ) {}

  /** Port of the node agent. It stays reachable whatever happens to the firewall. */
  getAgentPort(): number {
    return this.nodes.getAgentPort();
  }

  isToolingBusy(itemId: string): boolean {
    return this.toolingRuns.has(itemId);
  }

  /** Kind of the tooling run in progress for the item, null when none. */
  toolingRunKind(itemId: string): 'install' | 'uninstall' | null {
    return this.toolingRuns.get(itemId)?.kind ?? null;
  }

  /** Resolves when the tooling run in progress ends (immediately when none runs); never rejects. */
  async waitForTooling(itemId: string): Promise<void> {
    await this.toolingRuns.get(itemId)?.promise;
  }

  /** Last failed install of the item (this process), null when the last install did not fail. */
  toolingFailure(itemId: string): { at: Date; message: string } | null {
    return this.toolingFailures.get(itemId) ?? null;
  }

  /** Throws the client errors of an unreachable host (no agent; no SSH key or public IP). */
  async assertReachable(item: ServiceRecord): Promise<void> {
    if (await this.nodes.usesAgent(item)) return;

    resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }
  }

  async run(
    item: ServiceRecord,
    command: string,
    options: {
      timeoutMs: number;
      purpose?: string;
      mode?: 'interactive' | 'durable';
      waitForSshMs?: number;
      /** The script carries secrets (owned changes with transit-only keys): never stored by the node agent path. */
      sensitive?: boolean;
    },
  ): Promise<NodeExecResult> {
    const base = {
      purpose: options.purpose ?? NETWORK_MANAGER_PURPOSE,
      timeoutMs: options.timeoutMs,
      ...(options.mode ? { mode: options.mode } : {}),
      ...(options.sensitive ? { sensitive: true } : {}),
    };

    if (await this.nodes.usesAgent(item)) {
      return await this.nodes.exec(item, command, base);
    }

    const host = resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return await this.nodes.exec(item, command, {
      ...base,
      sshHost: host,
      waitForSshMs: options.waitForSshMs ?? SSH_WAIT_MS,
    });
  }

  /** Read-only detection of firewall, interfaces, routes and pending changes. */
  async detect(item: ServiceRecord): Promise<NetworkHostState> {
    const result = await this.run(item, NETWORK_DETECT_SCRIPT, { timeoutMs: DETECT_TIMEOUT_MS });

    if (!(result.stdout ?? '').includes('@@end')) {
      this.logger.warn(`Network detection failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new Error('Network detection failed');
    }

    return parseNetworkHostState(result.stdout ?? '', this.owners.findInterfaceOwner);
  }

  /** Marks the item busy for one change; false when another change runs. */
  tryBeginChange(itemId: string): boolean {
    if (this.changeBusy.has(itemId)) return false;

    this.changeBusy.add(itemId);

    return true;
  }

  endChange(itemId: string): void {
    this.changeBusy.delete(itemId);
  }

  /**
   * Applies one change with automatic rollback and confirms it through a new execution (a new SSH connection or agent
   * request). Never throws for host outcomes; transport errors before the change started are rethrown.
   */
  async applyWithConfirmation(
    item: ServiceRecord,
    change: {
      changeId: string;
      rollbackSeconds: number;
      files: readonly NetworkChangeFile[];
      apply: string;
      rollback: string;
      /** Files carry secrets: the stored node action payload is purged (see NodeExecOptions.sensitive). */
      sensitive?: boolean;
    },
  ): Promise<{ outcome: NetworkHostChangeOutcome; error?: string }> {
    const script = buildNetworkChangeScript(change);
    let applied: NodeExecResult;

    try {
      // Interactive, not durable: a change must never be redelivered after a reconnect (it would run unconfirmed).
      applied = await this.run(item, script, {
        timeoutMs: CHANGE_TIMEOUT_MS,
        ...(change.sensitive ? { sensitive: true } : {}),
      });
    } catch (error: unknown) {
      // The connection may have dropped mid-change: never confirm, the host rolls back by itself.
      this.logger.warn(`Network change ${change.changeId} on item ${item.id} interrupted: ${errorMessage(error)}`);

      return { outcome: 'rollback_pending', error: 'The server stopped answering during the change' };
    }

    if (isMarkerPresent(applied.stdout, NETWORK_CHANGE_BUSY_MARKER)) {
      return { outcome: 'busy', error: 'Another network change is in progress for this service' };
    }

    if (
      isMarkerPresent(applied.stdout, NETWORK_CHANGE_FAILED_MARKER) ||
      !isMarkerPresent(applied.stdout, NETWORK_CHANGE_APPLIED_MARKER)
    ) {
      this.logger.warn(
        `Network change ${change.changeId} failed on item ${item.id} (exit ${applied.code}): ${(applied.stderr ?? '').slice(-500)}`,
      );
      await this.cleanupMarkers(item, [change.changeId]);

      return { outcome: 'failed', error: changeFailureMessage(applied.stderr, change.sensitive) };
    }

    await delay(CONFIRM_DELAY_MS);

    try {
      const confirmed = await this.run(item, buildNetworkConfirmScript(change.changeId), {
        timeoutMs: CONFIRM_TIMEOUT_MS,
        waitForSshMs: 15_000,
      });

      if (isMarkerPresent(confirmed.stdout, NETWORK_CHANGE_CONFIRMED_MARKER)) {
        return { outcome: 'applied' };
      }

      if (isMarkerPresent(confirmed.stdout, NETWORK_CHANGE_ROLLED_BACK_MARKER)) {
        await this.cleanupMarkers(item, [change.changeId]);

        return { outcome: 'rolled_back', error: 'The change was rolled back on the server' };
      }

      return { outcome: 'rollback_pending', error: 'The change could not be confirmed' };
    } catch (error: unknown) {
      this.logger.warn(`Network change ${change.changeId} on item ${item.id} not confirmed: ${errorMessage(error)}`);

      return { outcome: 'rollback_pending', error: 'The server could not be reached after the change' };
    }
  }

  /**
   * Rolls back unconfirmed changes whose rollback timer is gone (a reboot dropped it, or the timer never ran). Never
   * waits for the change lock; changes with a running timer or rollback are left alone. Returns the rolled back ids.
   */
  async recoverStaleChanges(item: ServiceRecord): Promise<string[]> {
    try {
      const result = await this.run(item, NETWORK_RECOVER_NOW_SCRIPT, { timeoutMs: CHANGE_TIMEOUT_MS });

      return parseRecoveredChangeIds(result.stdout);
    } catch (error: unknown) {
      this.logger.warn(`Network change recovery failed on item ${item.id}: ${errorMessage(error)}`);

      return [];
    }
  }

  /**
   * A change without effect on connectivity (rules of a firewall that is off): applied once under the host lock, no
   * rollback timer, no confirmation.
   */
  async applyDirect(
    item: ServiceRecord,
    change: { files: readonly NetworkChangeFile[]; apply: string; sensitive?: boolean },
  ): Promise<{ outcome: 'applied' | 'failed' | 'busy'; error?: string }> {
    let result: NodeExecResult;

    try {
      result = await this.run(item, buildNetworkDirectChangeScript(change), {
        timeoutMs: CHANGE_TIMEOUT_MS,
        ...(change.sensitive ? { sensitive: true } : {}),
      });
    } catch (error: unknown) {
      this.logger.warn(`Network change on item ${item.id} not run: ${errorMessage(error)}`);

      return { outcome: 'failed', error: 'The server could not be reached' };
    }

    if (isMarkerPresent(result.stdout, NETWORK_CHANGE_BUSY_MARKER)) {
      return { outcome: 'busy', error: 'Another network change is in progress for this service' };
    }

    if (!isMarkerPresent(result.stdout, NETWORK_CHANGE_APPLIED_MARKER)) {
      this.logger.warn(
        `Network change failed on item ${item.id} (exit ${result.code}): ${(result.stderr ?? '').slice(-500)}`,
      );

      return { outcome: 'failed', error: changeFailureMessage(result.stderr, change.sensitive) };
    }

    return { outcome: 'applied' };
  }

  async cleanupMarkers(item: ServiceRecord, changeIds: readonly string[]): Promise<void> {
    if (changeIds.length === 0) return;

    try {
      await this.run(item, buildNetworkMarkerCleanupScript(changeIds), { timeoutMs: DETECT_TIMEOUT_MS });
    } catch (error: unknown) {
      this.logger.warn(`Network change marker cleanup failed on item ${item.id}: ${errorMessage(error)}`);
    }
  }

  /**
   * Starts the tooling install (or uninstall) in the background; a second call while one runs is ignored. Failures
   * are logged and reported through `onFailure`.
   */
  startTooling(
    item: ServiceRecord,
    kind: 'install' | 'uninstall',
    onFailure?: (error: unknown) => Promise<void> | void,
  ): boolean {
    if (this.toolingRuns.has(item.id)) return false;

    if (kind === 'install') this.toolingFailures.delete(item.id);

    const promise = this.runTooling(item, kind)
      .then(() => {
        if (kind === 'install') this.toolingFailures.delete(item.id);
      })
      .catch(async (error: unknown) => {
        this.logger.warn(`Network tooling ${kind} failed for item ${item.id}: ${errorMessage(error)}`);

        if (kind === 'install') this.toolingFailures.set(item.id, { at: new Date(), message: errorMessage(error) });

        try {
          await onFailure?.(error);
        } catch (callbackError: unknown) {
          this.logger.warn(`Network tooling failure callback failed: ${errorMessage(callbackError)}`);
        }
      })
      .finally(() => this.toolingRuns.delete(item.id));

    this.toolingRuns.set(item.id, { kind, promise });

    return true;
  }

  /** Installs or removes the tooling and waits for it (also used by the teardown). */
  async runTooling(item: ServiceRecord, kind: 'install' | 'uninstall'): Promise<void> {
    const script = kind === 'install' ? buildNetworkInstallScript() : buildNetworkUninstallScript();
    const marker = kind === 'install' ? NETWORK_TOOLING_READY_MARKER : NETWORK_TOOLING_REMOVED_MARKER;
    const result = await this.run(item, script, {
      timeoutMs: INSTALL_TIMEOUT_MS,
      purpose: NETWORK_MANAGER_SETUP_PURPOSE,
      mode: 'durable',
      waitForSshMs: REACHABLE_TIMEOUT_MS,
    });

    if (result.code !== 0 || !isMarkerPresent(result.stdout, marker)) {
      throw new Error(`Network tooling ${kind} failed on the host (exit ${result.code})`);
    }

    this.logger.log(`Network tooling ${kind} done on item ${item.id}`);
  }
}
