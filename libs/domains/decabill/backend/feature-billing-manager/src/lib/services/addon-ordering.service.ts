import {
  addonModuleKindsOf,
  type AddonOrdering,
  providerKindOf,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AddonModuleRegistryService } from './addon-module-registry.service';

/** Finds the add-on module that takes part in orders of a provider (for example Domain for registrars). */
@Injectable()
export class AddonOrderingService {
  constructor(private readonly registry: AddonModuleRegistryService) {}

  /** Null for servers, which the core prepares itself. */
  forProvider(providerId: string | null | undefined): AddonOrdering | null {
    const kind = providerKindOf(providerId);

    if (kind === 'server') {
      return null;
    }

    return (
      this.registry.list().find((module) => module.ordering && addonModuleKindsOf(module.key).includes(kind))
        ?.ordering ?? null
    );
  }

  /** Whether a module says that the next period of a subscription is paid already and cannot be cancelled anymore. */
  async isNextPeriodCommitted(subscriptionId: string): Promise<boolean> {
    for (const module of this.registry.list()) {
      if (await module.ordering?.isNextPeriodCommitted?.(subscriptionId)) {
        return true;
      }
    }

    return false;
  }
}
