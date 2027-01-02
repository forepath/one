import { IntegratedStackModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import {
  canonicalizeIntegratedProvisioningService,
  isIntegratedStackKey,
  registerIntegratedStackKeyAliases,
} from '../utils/scripts/integrated-provisioning-service';

/**
 * Registry of integrated stack modules (first-party contributors + DYNAMIC_INTEGRATED_STACK_MODULES).
 */
@Injectable()
export class IntegratedStackRegistryService {
  private readonly modules = new Map<string, IntegratedStackModule>();
  private readonly externalKeys = new Set<string>();

  /** `external`: loaded from DYNAMIC_INTEGRATED_STACK_MODULES (not a first-party contributor). */
  register(module: IntegratedStackModule, options?: { external?: boolean }): void {
    if (!isIntegratedStackKey(module.key)) {
      throw new Error(`Invalid integrated stack key: ${String(module.key)}`);
    }

    this.modules.set(module.key, module);
    registerIntegratedStackKeyAliases(module.key, {
      legacyKeys: module.legacyKeys,
      legacyDefault: module.legacyDefault,
    });

    if (options?.external) {
      this.externalKeys.add(module.key);
    } else {
      this.externalKeys.delete(module.key);
    }
  }

  isExternal(key: string): boolean {
    return this.externalKeys.has(key);
  }

  /**
   * External stacks that declare child add-ons in their code are read-only. All others use the child add-ons of their
   * integrated script.
   */
  hasEditableChildAddons(key: string): boolean {
    return !(this.isExternal(key) && (this.get(key)?.childAddons?.length ?? 0) > 0);
  }

  get(key: string): IntegratedStackModule | undefined {
    return this.modules.get(key);
  }

  has(key: string): boolean {
    return this.modules.has(key);
  }

  /** Registered stack for a stored or requested service id (legacy aliases resolved); undefined when none matches. */
  resolve(service: string | null | undefined): IntegratedStackModule | undefined {
    const key = canonicalizeIntegratedProvisioningService(service);

    return key ? this.modules.get(key) : undefined;
  }

  /** Display name of a service id: the stack's name, or the raw id when no stack is registered for it. */
  labelFor(service: string): string {
    return this.resolve(service)?.displayName ?? service;
  }

  list(): IntegratedStackModule[] {
    return Array.from(this.modules.values());
  }

  keys(): string[] {
    return Array.from(this.modules.keys());
  }
}
