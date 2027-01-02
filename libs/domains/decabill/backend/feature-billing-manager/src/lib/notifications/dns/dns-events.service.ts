import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { DnsZoneEntity } from '../../dns/entities/dns-zone.entity';

import type { DnsEventType } from './dns-events.types';

@Injectable()
export class DnsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: DnsEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  /** DNS zone administration; never provider credentials. */
  publishDnsZone(
    type: 'dns_zone.created' | 'dns_zone.updated' | 'dns_zone.deleted' | 'dns_zone.verified' | 'dns_zone.activated',
    zone: Pick<DnsZoneEntity, 'id' | 'name' | 'kind' | 'providerType' | 'status' | 'isServiceHostnameZone'> &
      Partial<Pick<DnsZoneEntity, 'ownerUserId' | 'customerDnsAccountId'>>,
  ): void {
    this.events.publish(
      type,
      {
        id: zone.id,
        name: zone.name,
        kind: zone.kind,
        providerType: zone.providerType,
        status: zone.status,
        isServiceHostnameZone: zone.isServiceHostnameZone,
        ownerUserId: zone.ownerUserId ?? null,
        customerDnsAccountId: zone.customerDnsAccountId ?? null,
      },
      zone.ownerUserId ?? undefined,
    );
  }
}
