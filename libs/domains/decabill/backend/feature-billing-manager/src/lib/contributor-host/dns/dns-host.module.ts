import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DNS_PLANS, DNS_SERVICES } from '../../dns/constants/dns.tokens';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';

import { PlansOfDnsService } from './plans-of-dns.service';

const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const OFFERS = [
  offer(DNS_PLANS, PlansOfDnsService),
  // Goes with the area subscriptions.
  offer(DNS_SERVICES, SubscriptionItemsRepository),
];

/** What the area dns needs from areas that are still in this library. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([ServicePlanEntity, SubscriptionItemEntity])],
  providers: [PlansOfDnsService, ServicePlansRepository, SubscriptionItemsRepository, ...OFFERS],
  exports: OFFERS.map(({ provide }) => provide),
})
export class DnsHostModule {}
