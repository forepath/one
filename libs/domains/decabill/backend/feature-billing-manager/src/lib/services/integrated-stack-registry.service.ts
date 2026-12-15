import { Injectable } from '@nestjs/common';
import type { MigrationInterface } from 'typeorm';

import type { DeclaredChildAddon } from '../utils/addon-children.utils';
import type { ContributorJobDefinition } from '../utils/contributor-job.types';
import type { IntegratedProvisioningService } from '../utils/scripts/integrated-provisioning-service';
import type { ServiceTabDefinition } from '../utils/service-detail-tabs.utils';

/** Inputs for an integrated stack to build cloud-init user-data at provision time. */
export interface IntegratedStackProvisionContext {
  hostname: string;
  baseDomain: string;
  effectiveConfig: Record<string, unknown>;
}

/**
 * First-party or dynamically loaded integrated product stack.
 * First-party stacks provide `buildUserData`; tab-only DYNAMIC modules may omit it.
 */
export interface IntegratedStackModule {
  readonly key: IntegratedProvisioningService | string;
  readonly displayName: string;
  /**
   * Cloud-init user-data for this stack. Required to provision the product; omitted on tab-only modules.
   */
  readonly buildUserData?: (ctx: IntegratedStackProvisionContext) => string;
  /**
   * SSH update command for already-provisioned hosts (image pull / compose recreate).
   */
  readonly buildUpdateCommand?: () => string;
  /**
   * Additional service-detail tabs when the item's configSnapshot.service matches this key.
   */
  readonly serviceTabs?: ServiceTabDefinition[];
  /**
   * Child addons (by catalog addon key) selected together with this stack. When an externally loaded stack
   * (DYNAMIC_INTEGRATED_STACK_MODULES) declares them, they replace the tenant stack settings and are read-only.
   */
  readonly childAddons?: DeclaredChildAddon[];
  /**
   * OS images the stack's user data works on: canonical ids (ubuntu-26.04), globs (ubuntu-*) or version comparisons
   * (ubuntu>=24.04). Omitted or empty = every image. Orders only offer images that match.
   */
  readonly compatibleOsImages?: readonly string[];
  readonly jobs?: ContributorJobDefinition[];
  readonly migrations?: Array<new () => MigrationInterface>;
}

/**
 * Registry of integrated stack modules (first-party contributors + DYNAMIC_INTEGRATED_STACK_MODULES).
 */
@Injectable()
export class IntegratedStackRegistryService {
  private readonly modules = new Map<string, IntegratedStackModule>();
  private readonly externalKeys = new Set<string>();

  /** `external`: loaded from DYNAMIC_INTEGRATED_STACK_MODULES (not a first-party contributor). */
  register(module: IntegratedStackModule, options?: { external?: boolean }): void {
    this.modules.set(module.key, module);

    if (options?.external) {
      this.externalKeys.add(module.key);
    } else {
      this.externalKeys.delete(module.key);
    }
  }

  isExternal(key: string): boolean {
    return this.externalKeys.has(key);
  }

  get(key: string): IntegratedStackModule | undefined {
    return this.modules.get(key);
  }

  has(key: string): boolean {
    return this.modules.has(key);
  }

  list(): IntegratedStackModule[] {
    return Array.from(this.modules.values());
  }
}
