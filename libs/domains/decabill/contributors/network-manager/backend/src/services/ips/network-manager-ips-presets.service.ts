import { ConflictException, HttpException, Injectable } from '@nestjs/common';

import type { NetworkPresetIssue } from '../../constants/network-presets.constants';
import { NetworkManagerIpsRepository } from '../../repositories/network-manager-ips.repository';
import type { IpsSetupLimits } from '../../types/network-ips.types';
import type { NetworkAccessOptions } from '../../types/network-manager.types';
import type { NetworkPresetSpec } from '../../types/network-presets.types';
import { effectiveIpsConfig, ipsSpec } from '../../utils/ips/ips-config.utils';
import { ipsProtectionAvailable } from '../../utils/ips/ips-files.utils';
import { busy, errorMessage } from '../../utils/network-errors.utils';
import { NetworkManagerAccessService } from '../network-manager-access.service';
import { NetworkManagerChangesService } from '../network-manager-changes.service';

import { NetworkManagerIpsConfigService } from './network-manager-ips-config.service';
import { NetworkManagerIpsSetupService } from './network-manager-ips-setup.service';

/** IDS / IPS settings that come from a preset. */
@Injectable()
export class NetworkManagerIpsPresetsService {
  constructor(
    private readonly access: NetworkManagerAccessService,
    private readonly changes: NetworkManagerChangesService,
    private readonly ipsConfig: NetworkManagerIpsConfigService,
    private readonly ipsSetup: NetworkManagerIpsSetupService,
    private readonly ipsRepository: NetworkManagerIpsRepository,
  ) {}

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
    const target = await this.access.getTarget(subscriptionId, itemId, options, 'internal');
    const row = await this.ipsRepository.ensure(itemId, subscriptionId);
    const config = effectiveIpsConfig(ipsSpec(spec), overrides, row.config.allowlist);

    if (row.status !== 'active') {
      const runId = await this.changes.whileIdle(itemId, async () => {
        const started = await this.ipsConfig.beginRun(itemId, ['off', 'failed'], 'installing');

        if (!started) throw busy();

        try {
          await extra.check?.();
        } catch (error: unknown) {
          await this.ipsRepository.finishRun(itemId, started, row.status === 'off' ? 'off' : 'failed', row.error);

          throw error;
        }

        return started;
      });
      const { outcome, error } = await this.ipsSetup.setup(target, options, runId, {
        preset: config,
        limits: extra.limits,
      });

      // Another process goes on with the installation.
      if (outcome === 'lost') throw busy();

      // The original error: a busy server is tried again and is no failure.
      if (outcome === 'failed')
        throw error instanceof HttpException ? error : new ConflictException(errorMessage(error));
    } else {
      const { status } = await this.ipsConfig.apply(subscriptionId, itemId, options, config, {
        access: 'internal',
        ...(extra.check ? { check: extra.check } : {}),
      });

      if (status !== 'applied') throw new ConflictException('The change was not confirmed and is rolled back');
    }

    const { services } = await this.ipsConfig.detect(target.item);

    return config.protections
      .filter((protection) => protection.enabled && !ipsProtectionAvailable(protection.key, services))
      .map((protection) => ({ ref: protection.key, code: 'service_missing' }));
  }

  /** Refuses while IDS / IPS is being set up or removed. */
  async assertIdle(itemId: string): Promise<void> {
    const status = (await this.ipsConfig.findCurrentRow(itemId))?.status;

    if (status === 'installing' || status === 'removing') throw busy();
  }
}
