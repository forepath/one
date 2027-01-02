import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { NodeExecutionService } from '../../../services/node-execution.service';
import { resolvePublicIp } from '../../network-manager/services/network-manager-host.service';
import { INTERCONNECT_PURPOSE, INTERCONNECT_SETUP_PURPOSE } from '../constants/interconnect.constants';
import {
  INTERCONNECT_DETECT_SCRIPT,
  parseInterconnectDetect,
  type InterconnectDetectResult,
} from '../utils/interconnect-detect.utils';
import {
  INTERCONNECT_FRR_FOREIGN_MARKER,
  INTERCONNECT_FRR_READY_MARKER,
  INTERCONNECT_TOOLING_READY_MARKER,
  INTERCONNECT_TOOLING_REMOVED_MARKER,
  INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER,
  buildFrrInstallScript,
  buildInterconnectInstallScript,
  buildInterconnectUninstallScript,
  parseInterconnectPublicKey,
} from '../utils/interconnect-scripts.utils';

const DETECT_TIMEOUT_MS = 60_000;
const INSTALL_TIMEOUT_MS = 20 * 60_000;
const REACHABLE_TIMEOUT_MS = 10 * 60_000;
const SSH_WAIT_MS = 60_000;

/** Result of the tooling install: the host's public key (the private key never leaves it) and the WireGuard probe. */
export interface InterconnectInstallResult {
  publicKey: string | null;
  wireguardAvailable: boolean;
}

export type InterconnectFrrInstallResult = 'ready' | 'foreign' | 'unavailable';

/**
 * Host side of Interconnect for everything that is not a mesh change: tooling install / uninstall, FRR install and the
 * read-only detection, through the node agent (SSH as fallback, to the validated public IP) like the Network Manager.
 * Mesh changes (links, policy, FRR configuration) go through the Network Manager change pipeline instead.
 */
@Injectable()
export class InterconnectHostService {
  private readonly logger = new Logger(InterconnectHostService.name);
  /** Tooling installs / uninstalls in progress (per process). */
  private readonly toolingRuns = new Map<
    string,
    { kind: 'install' | 'uninstall'; promise: Promise<InterconnectInstallResult | null> }
  >();
  /** Last failed install per item (cleared by the next start or success). */
  private readonly toolingFailures = new Map<string, { at: Date; message: string }>();

  constructor(private readonly nodeExecution: NodeExecutionService) {}

  isToolingBusy(itemId: string): boolean {
    return this.toolingRuns.has(itemId);
  }

  toolingRunKind(itemId: string): 'install' | 'uninstall' | null {
    return this.toolingRuns.get(itemId)?.kind ?? null;
  }

  toolingFailure(itemId: string): { at: Date; message: string } | null {
    return this.toolingFailures.get(itemId) ?? null;
  }

  /** Resolves when the tooling run in progress ends (immediately when none runs); never rejects. */
  async waitForTooling(itemId: string): Promise<InterconnectInstallResult | null> {
    return (await this.toolingRuns.get(itemId)?.promise) ?? null;
  }

  /** Throws the client errors of an unreachable host (no agent; no SSH key or public IP). */
  async assertReachable(item: SubscriptionItemEntity): Promise<void> {
    if (await this.nodeExecution.usesAgent(item)) return;

    resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }
  }

  async run(
    item: SubscriptionItemEntity,
    command: string,
    options: { timeoutMs: number; purpose?: string; mode?: 'interactive' | 'durable'; waitForSshMs?: number },
  ): Promise<NodeExecResult> {
    const base = {
      purpose: options.purpose ?? INTERCONNECT_PURPOSE,
      timeoutMs: options.timeoutMs,
      ...(options.mode ? { mode: options.mode } : {}),
    };

    if (await this.nodeExecution.usesAgent(item)) {
      return await this.nodeExecution.exec(item, command, base);
    }

    const host = resolvePublicIp(item);

    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return await this.nodeExecution.exec(item, command, {
      ...base,
      sshHost: host,
      waitForSshMs: options.waitForSshMs ?? SSH_WAIT_MS,
    });
  }

  /** Read-only state of the mesh on the host (links, WireGuard peers without keys, policy table, FRR). */
  async detect(item: SubscriptionItemEntity): Promise<InterconnectDetectResult> {
    const result = await this.run(item, INTERCONNECT_DETECT_SCRIPT, { timeoutMs: DETECT_TIMEOUT_MS });

    if (!(result.stdout ?? '').includes('@@end')) {
      this.logger.warn(`Interconnect detection failed on item ${item.id} (${result.transport}): exit ${result.code}`);
      throw new Error('Interconnect detection failed');
    }

    return parseInterconnectDetect(result.stdout ?? '');
  }

  /**
   * Starts the tooling install (or uninstall) in the background; a second call while one runs is ignored (false).
   * `onDone` gets the install result, `onFailure` the error (both never throw into the caller).
   */
  startTooling(
    item: SubscriptionItemEntity,
    kind: 'install' | 'uninstall',
    callbacks: {
      onDone?: (result: InterconnectInstallResult | null) => Promise<void> | void;
      onFailure?: (error: unknown) => Promise<void> | void;
    } = {},
  ): boolean {
    if (this.toolingRuns.has(item.id)) return false;

    if (kind === 'install') this.toolingFailures.delete(item.id);

    const promise = (kind === 'install' ? this.install(item) : this.uninstall(item).then(() => null))
      .then(async (result) => {
        if (kind === 'install') this.toolingFailures.delete(item.id);

        try {
          await callbacks.onDone?.(result);
        } catch (callbackError: unknown) {
          this.logger.warn(`Interconnect tooling callback failed: ${errorMessage(callbackError)}`);
        }

        return result;
      })
      .catch(async (error: unknown) => {
        this.logger.warn(`Interconnect tooling ${kind} failed for item ${item.id}: ${errorMessage(error)}`);

        if (kind === 'install') this.toolingFailures.set(item.id, { at: new Date(), message: errorMessage(error) });

        try {
          await callbacks.onFailure?.(error);
        } catch (callbackError: unknown) {
          this.logger.warn(`Interconnect tooling failure callback failed: ${errorMessage(callbackError)}`);
        }

        return null;
      })
      .finally(() => this.toolingRuns.delete(item.id));

    this.toolingRuns.set(item.id, { kind, promise });

    return true;
  }

  /** Installs the tooling (idempotent) and reads the host's public key back. */
  async install(item: SubscriptionItemEntity): Promise<InterconnectInstallResult> {
    const result = await this.run(item, buildInterconnectInstallScript(), {
      timeoutMs: INSTALL_TIMEOUT_MS,
      purpose: INTERCONNECT_SETUP_PURPOSE,
      mode: 'durable',
      waitForSshMs: REACHABLE_TIMEOUT_MS,
    });

    if (result.code !== 0 || !hasMarker(result.stdout, INTERCONNECT_TOOLING_READY_MARKER)) {
      throw new Error(`Interconnect tooling install failed on the host (exit ${result.code})`);
    }

    this.logger.log(`Interconnect tooling installed on item ${item.id}`);

    return {
      publicKey: parseInterconnectPublicKey(result.stdout),
      wireguardAvailable: !hasMarker(result.stdout, INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER),
    };
  }

  /** Installs FRR on demand (dynamic routing); never touches a foreign frr.conf. */
  /** FRR installs in progress (per process): concurrent reconciles of one server share one install. */
  private readonly frrRuns = new Map<string, Promise<InterconnectFrrInstallResult>>();

  async installFrr(item: SubscriptionItemEntity): Promise<InterconnectFrrInstallResult> {
    const running = this.frrRuns.get(item.id);

    if (running) return await running;

    const promise = this.runFrrInstall(item).finally(() => this.frrRuns.delete(item.id));

    this.frrRuns.set(item.id, promise);

    return await promise;
  }

  private async runFrrInstall(item: SubscriptionItemEntity): Promise<InterconnectFrrInstallResult> {
    const result = await this.run(item, buildFrrInstallScript(), {
      timeoutMs: INSTALL_TIMEOUT_MS,
      purpose: INTERCONNECT_SETUP_PURPOSE,
      mode: 'durable',
      waitForSshMs: REACHABLE_TIMEOUT_MS,
    });

    if (hasMarker(result.stdout, INTERCONNECT_FRR_FOREIGN_MARKER)) return 'foreign';

    return result.code === 0 && hasMarker(result.stdout, INTERCONNECT_FRR_READY_MARKER) ? 'ready' : 'unavailable';
  }

  /** Removes links, policy, FRR configuration, unit, program, key and the packages Decabill installed. */
  async uninstall(item: SubscriptionItemEntity): Promise<void> {
    const result = await this.run(item, buildInterconnectUninstallScript(), {
      timeoutMs: INSTALL_TIMEOUT_MS,
      purpose: INTERCONNECT_SETUP_PURPOSE,
      mode: 'durable',
      waitForSshMs: REACHABLE_TIMEOUT_MS,
    });

    if (result.code !== 0 || !hasMarker(result.stdout, INTERCONNECT_TOOLING_REMOVED_MARKER)) {
      throw new Error(`Interconnect tooling uninstall failed on the host (exit ${result.code})`);
    }
  }
}

function hasMarker(stdout: string | undefined, marker: string): boolean {
  return (stdout ?? '').split('\n').some((line) => line.trim() === marker);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
