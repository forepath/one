import { AdminCustomerDnsAccountsController } from '../../dns/controllers/admin-customer-dns-accounts.controller';
import { AdminDnsZonesController } from '../../dns/controllers/admin-dns-zones.controller';
import { CustomerDnsAccountsController } from '../../dns/controllers/customer-dns-accounts.controller';
import { CustomerDnsAccountEntity } from '../../dns/entities/customer-dns-account.entity';
import { DnsZoneGrantEntity } from '../../dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from '../../dns/entities/dns-zone.entity';
import { ReservedHostnameEntity } from '../../dns/entities/reserved-hostname.entity';
import { ServicePlanDnsZoneEntity } from '../../dns/entities/service-plan-dns-zone.entity';
import { DnsZoneGrantsRepository } from '../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../dns/repositories/dns-zones.repository';
import { ReservedHostnamesRepository } from '../../dns/repositories/reserved-hostnames.repository';
import { ServicePlanDnsZonesRepository } from '../../dns/repositories/service-plan-dns-zones.repository';
import { CustomerDnsAccountsService } from '../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../dns/services/dns-zones.service';
import { HostnameReservationService } from '../../dns/services/hostname-reservation.service';
import { LeasedHostnameDnsService } from '../../dns/services/leased-hostname-dns.service';
import { ServiceHostnameDnsService } from '../../dns/services/service-hostname-dns.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for domains and host names. */
export const DNS_PARTS = {
  controllers: {
    zones: [AdminDnsZonesController],
    accounts: [CustomerDnsAccountsController, AdminCustomerDnsAccountsController],
  },
  entities: {
    zones: [DnsZoneEntity, DnsZoneGrantEntity, ServicePlanDnsZoneEntity],
    hostnames: [ReservedHostnameEntity],
    accounts: [CustomerDnsAccountEntity],
  },
  providers: [
    HostnameReservationService,
    DnsZonesRepository,
    DnsZoneGrantsRepository,
    ServicePlanDnsZonesRepository,
    CustomerDnsAccountsService,
    DnsZonesService,
    ServiceHostnameDnsService,
    LeasedHostnameDnsService,
    ReservedHostnamesRepository,
  ],
  exports: [ServiceHostnameDnsService, HostnameReservationService, ReservedHostnamesRepository],
} satisfies AreaModuleParts;
