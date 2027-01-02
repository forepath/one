import type { PostalAvailability, PostalProvidersApi } from '@decabill/output-api';
import type { PostalProvider } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { OUTPUT_SETTINGS } from '../constants/output.settings';

/** Services that print and post letters. Contributors and installed packages bring them. */
@Injectable()
export class PostalProvidersService implements PostalProvidersApi<PostalProvider> {
  private readonly logger = new Logger(PostalProvidersService.name);
  private readonly providers = new Map<string, PostalProvider>();

  constructor(@Inject(OUTPUT_SETTINGS.token) private readonly settings: SettingsOf<typeof OUTPUT_SETTINGS>) {}

  contribute(provider: PostalProvider): void {
    if (!this.providers.has(provider.getType())) this.register(provider);
  }

  register(provider: PostalProvider): void {
    const type = provider.getType();

    if (this.providers.has(type)) {
      this.logger.warn(`Postal provider '${type}' is already registered. Overwriting.`);
    }

    this.providers.set(type, provider);
    this.logger.log(`Registered postal provider: ${type}`);
  }

  list(): PostalProvider[] {
    return [...this.providers.values()];
  }

  find(type: string): PostalProvider | null {
    return this.providers.get(type) ?? null;
  }

  /** The service that the tenant has chosen, if it has its access data. */
  findDefault(): PostalProvider | null {
    const provider = this.find(this.settings.postalProvider);

    return provider?.isConfigured() ? provider : null;
  }

  getAvailability(): PostalAvailability {
    const provider = this.findDefault();

    return {
      available: provider !== null,
      provider: provider?.getType() ?? null,
      providerName: provider?.getDisplayName() ?? null,
    };
  }
}
