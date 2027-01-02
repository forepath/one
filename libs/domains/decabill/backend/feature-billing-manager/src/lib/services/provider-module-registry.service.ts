import { BillingProviderModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

/**
 * Registry of runtime billing provider modules (first-party contributors + DYNAMIC_BILLING_PROVIDER_MODULES).
 */
@Injectable()
export class ProviderModuleRegistryService {
  private readonly modules = new Map<string, BillingProviderModule>();

  register(module: BillingProviderModule): void {
    this.modules.set(module.id, module);
  }

  get(id: string): BillingProviderModule | undefined {
    return this.modules.get(id);
  }

  has(id: string): boolean {
    return this.modules.has(id);
  }

  supportsProvisioning(id: string): boolean {
    return typeof this.get(id)?.provision === 'function';
  }

  list(): BillingProviderModule[] {
    return Array.from(this.modules.values());
  }
}
