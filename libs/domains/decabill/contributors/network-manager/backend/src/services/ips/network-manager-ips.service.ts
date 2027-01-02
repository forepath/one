import type { NetworkHostState } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';

import {
  NETWORK_IPS_PRESET_CODE,
  NETWORK_IPS_PROTECTED_ADDRESS_CODE,
  type NetworkIpsMode,
} from '../../constants/network-ips.constants';
import type { NetworkIpsBlockResultDto, NetworkIpsSettingsDto, NetworkIpsStateDto } from '../../dto/network-ips.dto';
import type { NetworkChangeResultDto } from '../../dto/network-overview.dto';
import { NetworkManagerIpsRepository } from '../../repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../../repositories/network-manager-presets.repository';
import type { IpsHostState } from '../../types/network-ips.types';
import type { NetworkAccessOptions } from '../../types/network-manager.types';
import { effectiveIpsConfig, ipsSpec, normalizeIpsConfig } from '../../utils/ips/ips-config.utils';
import { ipsProtectionAvailable } from '../../utils/ips/ips-files.utils';
import {
  builtinIpsRanges,
  knownSources,
  normalizeBlockAddress,
  protectedIpsRange,
} from '../../utils/ips/ips-ranges.utils';
import { buildIpsBlockScript, buildIpsUnblockScript } from '../../utils/ips/ips-scripts.utils';
import { busy, errorMessage, notEnabled, unwrap } from '../../utils/network-errors.utils';
import { resolveNetworkManagerConfig } from '../../utils/network-manager-config.utils';
import { isFirewallPresetSpec } from '../../utils/presets/preset-specs.utils';
import { NetworkManagerAccessService } from '../network-manager-access.service';
import { NetworkManagerChangesService } from '../network-manager-changes.service';
import { NetworkManagerHostService } from '../network-manager-host.service';

import { NetworkManagerIpsConfigService } from './network-manager-ips-config.service';
import { NetworkManagerIpsSetupService } from './network-manager-ips-setup.service';

/**
 * IDS / IPS of a service: Fail2Ban with own jails that blocks in an own nftables table. Off until it is enabled; an existing
 * Fail2Ban setup keeps its jails. Blocked addresses are read from the server and never stored.
 */
@Injectable()
export class NetworkManagerIpsService {
  private readonly logger = new Logger(NetworkManagerIpsService.name);

  constructor(
    private readonly access: NetworkManagerAccessService,
    private readonly changes: NetworkManagerChangesService,
    private readonly host: NetworkManagerHostService,
    private readonly ipsConfig: NetworkManagerIpsConfigService,
    private readonly ipsSetup: NetworkManagerIpsSetupService,
    private readonly ipsRepository: NetworkManagerIpsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
  ) {}

  async getState(subscriptionId: string, itemId: string, options: NetworkAccessOptions): Promise<NetworkIpsStateDto> {
    const target = await this.access.getTarget(subscriptionId, itemId, options, 'read');
    const row = await this.ipsConfig.findCurrentRow(itemId);
    const { config, assignment } = await this.ipsConfig.effectiveConfig(itemId, row);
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
      const [ips, network] = await Promise.all([this.ipsConfig.detect(target.item), this.host.detect(target.item)]);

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
    const target = await this.access.getTarget(subscriptionId, itemId, options, 'write');
    const row = await this.ipsRepository.ensure(itemId, subscriptionId);

    if (row.status === 'active') throw new ConflictException('IDS / IPS is already on');

    const runId = await this.ipsConfig.beginRun(itemId, ['off', 'failed'], 'installing');

    if (!runId) throw busy();

    if (input.mode) await this.ipsRepository.saveConfig(itemId, { ...row.config, mode: input.mode });

    await this.access.recordAction(target, options, { action: 'enable', resourceType: 'ips', resourceId: itemId });
    this.ipsSetup.inBackground(this.ipsSetup.setup(target, options, runId));

    return { started: true };
  }

  /** Removes Decabill's jails, blocks and files, and Fail2Ban when Decabill installed it (background). */
  async disable(subscriptionId: string, itemId: string, options: NetworkAccessOptions): Promise<{ started: boolean }> {
    const target = await this.access.getTarget(subscriptionId, itemId, options, 'write');
    // Not during a change: it (or its rollback) would bring the files back after the removal.
    const runId = await this.changes.whileIdle(itemId, async () => {
      const started = await this.ipsConfig.beginRun(itemId, ['active', 'failed'], 'removing');

      if (!started) {
        if ((await this.ipsRepository.findByItemId(itemId))?.status === 'removing') throw busy();

        throw notEnabled();
      }

      // The settings of a preset end with it: the service keeps its own ones for the next time.
      for (const assignment of await this.assignmentsRepository.listByItemId(itemId, 'ips')) {
        await this.assignmentsRepository.delete(assignment.id);
      }

      return started;
    });

    await this.access.recordAction(target, options, { action: 'disable', resourceType: 'ips', resourceId: itemId });
    this.ipsSetup.inBackground(this.ipsSetup.removeFromHost(target.item, runId));

    return { started: true };
  }

  async updateSettings(
    subscriptionId: string,
    itemId: string,
    input: NetworkIpsSettingsDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    await this.access.getTarget(subscriptionId, itemId, options, 'write');

    const row = await this.ipsConfig.getActiveRow(itemId);
    const { assignment } = await this.ipsConfig.effectiveConfig(itemId, row);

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
    const result = await this.ipsConfig.apply(subscriptionId, itemId, options, config, {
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
    const target = await this.access.getTarget(subscriptionId, itemId, options, 'write');
    const address = unwrap(normalizeBlockAddress(rawAddress));
    const row = await this.ipsConfig.getActiveRow(itemId);
    const { config } = await this.ipsConfig.effectiveConfig(itemId, row);
    let ips: IpsHostState;
    let network: NetworkHostState;

    try {
      [ips, network] = await Promise.all([this.ipsConfig.detect(target.item), this.host.detect(target.item)]);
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

    await this.ipsConfig.runAction(target.item, buildIpsBlockScript(address));
    // The address itself stays out of the audit trail and the webhook.
    await this.access.recordAction(target, options, {
      action: 'block',
      resourceType: 'ips_address',
      resourceId: itemId,
    });

    return { address };
  }

  async unblock(
    subscriptionId: string,
    itemId: string,
    rawAddress: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkIpsBlockResultDto> {
    const target = await this.access.getTarget(subscriptionId, itemId, options, 'write');
    const address = unwrap(normalizeBlockAddress(rawAddress));

    await this.ipsConfig.getActiveRow(itemId);
    await this.ipsConfig.runAction(target.item, buildIpsUnblockScript(address));
    await this.access.recordAction(target, options, {
      action: 'unblock',
      resourceType: 'ips_address',
      resourceId: itemId,
    });

    return { address };
  }
}
