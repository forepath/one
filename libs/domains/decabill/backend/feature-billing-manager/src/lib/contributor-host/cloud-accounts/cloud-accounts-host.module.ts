import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';

import {
  ACCOUNT_PROVIDERS,
  ACCOUNT_SERVICE_TYPES,
  ACCOUNT_SERVICES,
} from '../../cloud-accounts/constants/cloud-accounts.tokens';
import { ProvisioningDispatchService } from '../../services/provisioning-dispatch.service';

import { ProvidersOfAccountsService } from './providers-of-accounts.service';
import { ServiceTypesOfAccountsService } from './service-types-of-accounts.service';
import { ServicesOfAccountsService } from './services-of-accounts.service';

const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const OFFERS = [
  offer(ACCOUNT_SERVICE_TYPES, ServiceTypesOfAccountsService),
  offer(ACCOUNT_SERVICES, ServicesOfAccountsService),
  offer(ACCOUNT_PROVIDERS, ProvidersOfAccountsService),
];

/** What the area cloud-accounts needs from areas that are still in this library. */
@Global()
@Module({
  providers: [
    ProvidersOfAccountsService,
    ProvisioningDispatchService,
    ServiceTypesOfAccountsService,
    ServicesOfAccountsService,
    ...OFFERS,
  ],
  exports: OFFERS.map(({ provide }) => provide),
})
export class CloudAccountsHostModule {}
