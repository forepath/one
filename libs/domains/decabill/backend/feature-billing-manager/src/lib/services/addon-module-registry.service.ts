import { BillingAddonModule, registerAddonModuleKinds } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

/**
 * Registry of dynamically loaded addon modules (DYNAMIC_ADDON_MODULES) and builtins.
 */
@Injectable()
export class AddonModuleRegistryService {
  private readonly modules = new Map<string, BillingAddonModule>();

  register(module: BillingAddonModule): void {
    registerAddonModuleKinds(module.key, module.serviceKinds);
    this.modules.set(module.key, module);
  }

  /** Adds what a contributor declares next to its add-on, for example a tab. */
  extend(key: string, extend: (module: BillingAddonModule) => Partial<BillingAddonModule>): void {
    const module = this.modules.get(key);

    if (!module) throw new Error(`"${key}" has to declare its add-on before what belongs to it`);

    Object.assign(module, extend(module));
  }

  get(key: string): BillingAddonModule | undefined {
    return this.modules.get(key);
  }

  has(key: string): boolean {
    return this.modules.has(key);
  }

  list(): BillingAddonModule[] {
    return Array.from(this.modules.values());
  }
}
