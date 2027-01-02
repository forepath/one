import {
  type CustomerEventEmailDetails,
  type DnsZoneGrantRecord,
  type DnsZoneRecord,
  EVENTS,
  type EventsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { DnsRecordChange } from '../types/dns-events.types';

/** Reports what happened to domains, subdomains and records. */
@Injectable()
export class DnsEventsService {
  constructor(@Inject(EVENTS) private readonly events: EventsApi) {}

  /** `email`: values for the email to the owner. Domains without an owner get none. */
  publishZone(
    type: 'dns_zone.deleted' | 'dns_zone.expiring' | 'dns_zone.expired' | 'dns_zone.records_left',
    zone: DnsZoneRecord,
    extra: { removalAt?: string; records?: string } = {},
    email?: CustomerEventEmailDetails['context'],
  ): void {
    const userId = zone.ownerUserId ?? undefined;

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
        ...extra,
      },
      userId,
      userId && email ? { userId, context: email } : undefined,
    );
  }

  publishGrant(
    type: 'dns_zone.grant.created' | 'dns_zone.grant.updated' | 'dns_zone.grant.deleted',
    grant: DnsZoneGrantRecord,
  ): void {
    this.events.publish(type, {
      id: grant.id,
      subscriptionId: grant.subscriptionId,
      zoneId: grant.zoneId,
      scope: grant.scope,
      label: grant.scope === 'subdomain' ? grant.label : null,
      access: grant.access,
      origin: grant.origin,
    });
  }

  /** Never the content of the record, it may hold verification tokens. */
  publishRecord(
    type: 'dns_zone.record.created' | 'dns_zone.record.updated' | 'dns_zone.record.deleted',
    change: DnsRecordChange,
  ): void {
    this.events.publish(type, { ...change });
  }
}
