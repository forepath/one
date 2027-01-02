import { Injectable } from '@nestjs/common';

import { NetworkManagerIpsSetupService } from '../services/ips/network-manager-ips-setup.service';
import { NetworkManagerPresetRolloutService } from '../services/presets/network-manager-preset-rollout.service';

/** Goes on with what was interrupted or had to wait: removals of IDS / IPS and changed presets. */
@Injectable()
export class NetworkManagerRolloutJob {
  constructor(
    private readonly ipsSetup: NetworkManagerIpsSetupService,
    private readonly rollout: NetworkManagerPresetRolloutService,
  ) {}

  async run(): Promise<void> {
    await this.ipsSetup.resumeRemovals();
    await this.rollout.resumeTenant();
  }
}
