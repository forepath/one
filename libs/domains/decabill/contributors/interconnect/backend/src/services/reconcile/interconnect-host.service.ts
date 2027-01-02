import { resolvePublicIp } from '@decabill/network-manager-api';
import {
  NODE_EXECUTION,
  type NodeExecResult,
  type NodeExecutionApi,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import { INTERCONNECT_DETECT_SCRIPT } from '../../constants/host/interconnect-detect.constants';
import { DETECT_TIMEOUT_MS } from '../../constants/host/interconnect-host.constants';
import { INSTALL_TIMEOUT_MS } from '../../constants/host/interconnect-host.constants';
import { REACHABLE_TIMEOUT_MS } from '../../constants/host/interconnect-host.constants';
import { SSH_WAIT_MS } from '../../constants/host/interconnect-host.constants';
import {
  INTERCONNECT_FRR_FOREIGN_MARKER,
  INTERCONNECT_FRR_READY_MARKER,
  INTERCONNECT_TOOLING_READY_MARKER,
  INTERCONNECT_TOOLING_REMOVED_MARKER,
  INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER,
} from '../../constants/host/interconnect-scripts.constants';
import { INTERCONNECT_PURPOSE, INTERCONNECT_SETUP_PURPOSE } from '../../constants/interconnect.constants';
import type { InterconnectDetectResult } from '../../types/interconnect-detect.types';
import type { InterconnectFrrInstallResult, InterconnectInstallResult } from '../../types/interconnect-tooling.types';
import {
  buildFrrInstallScript,
  buildInterconnectInstallScript,
  buildInterconnectUninstallScript,
  parseInterconnectPublicKey,
} from '../../utils/host/interconnect-tooling.utils';
import { parseInterconnectDetect } from '../../utils/interconnect-detect.utils';
import { errorMessage } from '../../utils/interconnect-errors.utils';
import { hasMarker } from '../../utils/interconnect-tooling.utils';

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

  /** FRR installs in progress (per process): concurrent reconciles of one server share one install. */
  private readonly frrRuns = new Map<string, Promise<InterconnectFrrInstallResult>>();

  constructor(@Inject(NODE_EXECUTION) private readonly nodes: NodeExecutionApi) {}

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
    options: { timeoutMs: number; purpose?: string; mode?: 'interactive' | 'durable'; waitForSshMs?: number },
  ): Promise<NodeExecResult> {
    const base = {
      purpose: options.purpose ?? INTERCONNECT_PURPOSE,
      timeoutMs: options.timeoutMs,
      ...(options.mode ? { mode: options.mode } : {}),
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

  /** Read-only state of the mesh on the host (links, WireGuard peers without keys, policy table, FRR). */
  async detect(item: ServiceRecord): Promise<InterconnectDetectResult> {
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
    item: ServiceRecord,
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
  async install(item: ServiceRecord): Promise<InterconnectInstallResult> {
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
  async installFrr(item: ServiceRecord): Promise<InterconnectFrrInstallResult> {
    const running = this.frrRuns.get(item.id);

    if (running) return await running;

    const promise = this.runFrrInstall(item).finally(() => this.frrRuns.delete(item.id));

    this.frrRuns.set(item.id, promise);

    return await promise;
  }

  /** Removes links, policy, FRR configuration, unit, program, key and the packages Decabill installed. */
  async uninstall(item: ServiceRecord): Promise<void> {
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

  private async runFrrInstall(item: ServiceRecord): Promise<InterconnectFrrInstallResult> {
    const result = await this.run(item, buildFrrInstallScript(), {
      timeoutMs: INSTALL_TIMEOUT_MS,
      purpose: INTERCONNECT_SETUP_PURPOSE,
      mode: 'durable',
      waitForSshMs: REACHABLE_TIMEOUT_MS,
    });

    if (hasMarker(result.stdout, INTERCONNECT_FRR_FOREIGN_MARKER)) return 'foreign';

    return result.code === 0 && hasMarker(result.stdout, INTERCONNECT_FRR_READY_MARKER) ? 'ready' : 'unavailable';
  }
}
