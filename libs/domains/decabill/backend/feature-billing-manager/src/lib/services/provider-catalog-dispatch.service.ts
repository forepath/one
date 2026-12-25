import { Injectable } from '@nestjs/common';

import type { OsImageDto } from '../dto/os-image.dto';
import type { ProviderLocationDto } from '../dto/provider-location.dto';
import type { ServerTypeDto } from '../dto/server-type.dto';

import type {
  ProviderAvailabilityParams,
  ProviderAvailabilityResult,
  ServerTypeCatalogOptions,
} from './provider-module-registry.service';
import { ProviderModuleRegistryService } from './provider-module-registry.service';
import { ProviderRegistryService } from './provider-registry.service';

/**
 * Dispatches provider catalog and availability reads to registered modules.
 */
@Injectable()
export class ProviderCatalogDispatchService {
  constructor(
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly providerRegistry: ProviderRegistryService,
  ) {}

  async getLocations(providerId: string, providerDefaults?: Record<string, string>): Promise<ProviderLocationDto[]> {
    const module = this.providerModuleRegistry.get(providerId);

    if (!module?.getLocations) {
      return [];
    }

    return module.getLocations(providerDefaults);
  }

  async getServerTypes(
    providerId: string,
    providerDefaults?: Record<string, string>,
    options?: ServerTypeCatalogOptions,
  ): Promise<ServerTypeDto[]> {
    const module = this.providerModuleRegistry.get(providerId);

    if (!module?.getServerTypes) {
      return [];
    }

    return options ? module.getServerTypes(providerDefaults, options) : module.getServerTypes(providerDefaults);
  }

  /**
   * OS image catalog of a provider (canonical ids). Empty when the provider has no catalog hook or does not declare
   * `supportsOsImageSelection` (fail closed: such providers keep provisioning their own default image).
   */
  async getOsImages(providerId: string, providerDefaults?: Record<string, string>): Promise<OsImageDto[]> {
    const module = this.providerModuleRegistry.get(providerId);

    if (!module?.getOsImages || !this.supportsOsImageSelection(providerId)) {
      return [];
    }

    return module.getOsImages(providerDefaults);
  }

  /** True when the provider declares OS image selection and implements the catalog hook. */
  supportsOsImageSelection(providerId: string | null | undefined): boolean {
    const trimmed = providerId?.trim();

    if (!trimmed) {
      return false;
    }

    return (
      this.providerRegistry.getProvider(trimmed)?.supportsOsImageSelection === true &&
      typeof this.providerModuleRegistry.get(trimmed)?.getOsImages === 'function'
    );
  }

  /** Declared currency of a provider's catalog prices (upper-case; EUR when the module declares none). */
  catalogCurrency(providerId: string): string {
    return (this.providerModuleRegistry.get(providerId)?.catalogCurrency || 'EUR').trim().toUpperCase();
  }

  async checkAvailability(
    provider: string,
    region: string,
    serverType: string,
    providerDefaults?: Record<string, string>,
  ): Promise<ProviderAvailabilityResult> {
    const module = this.providerModuleRegistry.get(provider);
    const params: ProviderAvailabilityParams = { region, serverType, providerDefaults };

    if (module?.checkAvailability) {
      return module.checkAvailability(params);
    }

    return { isAvailable: true };
  }

  requiresProvisioning(providerId: string | undefined): boolean {
    const trimmed = providerId?.trim();

    if (!trimmed) {
      return false;
    }

    return this.providerModuleRegistry.supportsProvisioning(trimmed);
  }

  /** Whether server types and prices of the provider depend on the region (see `hasRegionalCatalog`). */
  hasRegionalCatalog(providerId: string | null | undefined): boolean {
    const trimmed = providerId?.trim();

    return trimmed ? this.providerRegistry.getProvider(trimmed)?.hasRegionalCatalog === true : false;
  }

  hasRegisteredMetadata(providerId: string | undefined): boolean {
    const trimmed = providerId?.trim();

    if (!trimmed) {
      return false;
    }

    return this.providerRegistry.hasProvider(trimmed);
  }
}
