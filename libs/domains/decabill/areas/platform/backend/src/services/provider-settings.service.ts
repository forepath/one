import type { ProviderSettingsApi, ProviderSettingsSource } from '@decabill/platform-api';
import { SETTINGS, type SettingsApi } from '@forepath/settings-api';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { buildProviderSettingDefinitions } from '../utils/provider-settings.utils';

/** Adds the settings that providers and add-ons declare to the settings page. */
@Injectable()
export class ProviderSettingsService implements ProviderSettingsApi {
  private readonly logger = new Logger(ProviderSettingsService.name);

  constructor(@Inject(SETTINGS) private readonly settings: SettingsApi) {}

  async register(sources: readonly ProviderSettingsSource[], knownKeys: readonly string[]): Promise<void> {
    const definitions = buildProviderSettingDefinitions(sources, knownKeys, (message) => this.logger.warn(message));

    if (definitions.length === 0) return;

    const added = await this.settings.addDefinitions(definitions);

    if (added.length > 0) {
      this.logger.log(`Registered provider settings: ${added.join(', ')}`);
    }
  }
}
