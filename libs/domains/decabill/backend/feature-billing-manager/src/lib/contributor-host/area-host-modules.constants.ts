import type { Type } from '@nestjs/common';

import { CloudAccountsHostModule } from './cloud-accounts/cloud-accounts-host.module';
import { DnsHostModule } from './dns/dns-host.module';
import { PromotionsHostModule } from './promotions/promotions-host.module';
import { ScriptsHostModule } from './scripts/scripts-host.module';
import { ServersHostModule } from './servers/servers-host.module';
import { TaxCurrencyHostModule } from './tax-currency/tax-currency-host.module';

/** What areas need from this library while they move out. Global, for the areas and for what is still here. */
export const AREA_HOST_MODULES: Type<unknown>[] = [
  ScriptsHostModule,
  ServersHostModule,
  CloudAccountsHostModule,
  DnsHostModule,
  PromotionsHostModule,
  TaxCurrencyHostModule,
];
