import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { DOMAIN_DISPLAY_NAME, DOMAIN_MODULE_KEY } from '../constants/domain-manager.constants';
import { DomainLifecycleService } from '../services/domain-lifecycle.service';
import { DomainOrderingService } from '../services/domain-ordering.service';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/** Delivers services whose provider is a registrar. The registrars are providers of their own, like those of servers. */
@Injectable()
export class DomainManagerAddon implements BillingAddonModule {
  readonly key = DOMAIN_MODULE_KEY;
  readonly displayName = DOMAIN_DISPLAY_NAME;
  readonly serviceKinds: BillingAddonModule['serviceKinds'] = ['domain'];
  /** Always in the catalog (active, not deletable). Every domain plan has it. */
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: DOMAIN_MODULE_KEY,
    name: DOMAIN_DISPLAY_NAME,
    description: 'Domain registration, transfer, renewal and settings at a registrar.',
  };

  constructor(
    private readonly lifecycle: DomainLifecycleService,
    readonly ordering: DomainOrderingService,
  ) {}

  async provision(ctx: Context<'provision'>): Promise<void> {
    await this.lifecycle.provision(ctx.subscriptionId);
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    await this.lifecycle.endContract(ctx.subscriptionId);
  }
}
