import type { NetworkChangeFile, NetworkHostState } from '@decabill/network-manager-api';
import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Injectable } from '@nestjs/common';

import { EMPTY_PLAN } from '../../constants/network-changes.constants';
import { NETWORK_IPS_ACTION_MARKER, NETWORK_IPS_DETECT_SCRIPT } from '../../constants/network-ips-scripts.constants';
import type { NetworkManagerIpsEntity } from '../../entities/network-manager-ips.entity';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import { NetworkManagerIpsRepository } from '../../repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import type { EffectiveConfig, IpsHostState, NetworkIpsConfig } from '../../types/network-ips.types';
import type { NetworkAccessOptions, NetworkChangeOutcome } from '../../types/network-manager.types';
import { delay } from '../../utils/concurrency.utils';
import { defaultIpsConfig, effectiveIpsConfig, ipsSpec } from '../../utils/ips/ips-config.utils';
import { buildIpsFiles, ipsFilesHash } from '../../utils/ips/ips-files.utils';
import { parseIpsHostState } from '../../utils/ips/ips-host-state.utils';
import { builtinIpsRanges, knownSources } from '../../utils/ips/ips-ranges.utils';
import { ipsApplyCommands } from '../../utils/ips/ips-scripts.utils';
import { busy, isBusy, notEnabled } from '../../utils/network-errors.utils';
import { isMarkerPresent } from '../../utils/network-tooling-scripts.utils';
import { NetworkManagerChangesService } from '../network-manager-changes.service';
import { NetworkManagerHostService } from '../network-manager-host.service';
import { NetworkManagerOwnersService } from '../network-manager-owners.service';

const DETECT_TIMEOUT_MS = 60_000;
const ACTION_TIMEOUT_MS = 60_000;
/** An install or removal without a sign of life for this long lost its process (API restart). */
const STALE_RUN_MS = 5 * 60_000;
const BUSY_RETRIES = 12;
const BUSY_RETRY_MS = 10_000;

/** Settings that apply to a server, and the change that brings them there. */
@Injectable()
export class NetworkManagerIpsConfigService {
  constructor(
    private readonly changes: NetworkManagerChangesService,
    private readonly host: NetworkManagerHostService,
    private readonly owners: NetworkManagerOwnersService,
    private readonly ipsRepository: NetworkManagerIpsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  /** Id of the started run; null when the status does not allow it. A run that lost its process is taken over. */
  async beginRun(
    itemId: string,
    from: Parameters<NetworkManagerIpsRepository['beginRun']>[1],
    status: 'installing' | 'removing',
  ): Promise<string | null> {
    await this.findCurrentRow(itemId);

    return await this.ipsRepository.beginRun(itemId, from, status);
  }

  /** One configuration change through the pipeline; without a difference on the server nothing runs. */
  async apply(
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
  ): Promise<NetworkChangeOutcome> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.changes.change(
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

  async detect(item: ServiceRecord): Promise<IpsHostState> {
    const result = await this.host.run(item, NETWORK_IPS_DETECT_SCRIPT, { timeoutMs: DETECT_TIMEOUT_MS });

    if (!(result.stdout ?? '').includes('@@end')) throw new Error('IDS / IPS detection failed');

    return parseIpsHostState(result.stdout ?? '');
  }

  async render(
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
      tunnels: await this.owners.listTunnels(itemId),
    });
  }

  isIntact(ips: IpsHostState, files: readonly NetworkChangeFile[]): boolean {
    return ips.active && ips.tableLoaded && ips.hash !== null && ips.hash === ipsFilesHash(files);
  }

  async runAction(item: ServiceRecord, script: string): Promise<void> {
    let done = false;

    try {
      const result = await this.host.run(item, script, { timeoutMs: ACTION_TIMEOUT_MS });

      done = isMarkerPresent(result.stdout, NETWORK_IPS_ACTION_MARKER);
    } catch {
      throw new ConflictException('The server could not be reached');
    }

    if (!done) throw new ConflictException('The change could not be applied on the server');
  }

  async effectiveConfig(itemId: string, row: NetworkManagerIpsEntity | null): Promise<EffectiveConfig> {
    const assignment =
      (await this.assignmentsRepository.listByItemId(itemId, 'ips')).find((candidate) => candidate.appliedSpec) ?? null;
    const own = row?.config ?? defaultIpsConfig();

    return {
      assignment,
      config: assignment
        ? effectiveIpsConfig(ipsSpec(assignment.appliedSpec), assignment.overrides, own.allowlist)
        : own,
    };
  }

  /** The row; an install or removal that lost its process counts as failed. */
  async findCurrentRow(itemId: string): Promise<NetworkManagerIpsEntity | null> {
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

  async getActiveRow(itemId: string): Promise<NetworkManagerIpsEntity> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (row?.status !== 'active') throw notEnabled();

    return row;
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

  /** Only while IDS / IPS is on, or for the installation in progress itself. */
  private async assertMayChange(itemId: string, runId: string | undefined): Promise<void> {
    const row = await this.ipsRepository.findByItemId(itemId);

    if (row?.status === 'active' || (runId && row?.runId === runId)) return;

    throw row?.status === 'installing' || row?.status === 'removing' ? busy() : notEnabled();
  }
}
