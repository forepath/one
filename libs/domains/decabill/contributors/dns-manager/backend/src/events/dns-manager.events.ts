import { event } from '@forepath/shared/backend/util-contributors';

import {
  DNS_DOMAIN_EXPIRED_EMAIL,
  DNS_DOMAIN_EXPIRING_EMAIL,
  DNS_RECORDS_LEFT_EMAIL,
} from '../constants/dns-manager-emails.constants';
import {
  DnsZoneExpiringPayload,
  DnsZoneGrantPayload,
  DnsZonePayload,
  DnsZoneRecordPayload,
  DnsZoneRecordsLeftPayload,
} from '../dto/dns-manager-events.dto';

const ACCESS = { scope: 'dns:read', webhook: true } as const;
const NOTICE = { audience: 'customer', severity: 'warning' } as const;
const ZONE_PARAMS = [['zoneId', 'id'], 'name'] as const;
const GRANT = { ...ACCESS, payload: DnsZoneGrantPayload } as const;
const RECORD = { ...ACCESS, payload: DnsZoneRecordPayload } as const;

/** The host declares the events of the zones themselves, for example `dns_zone.deleted`. */
export const DNS_MANAGER_EVENTS = [
  event('dns_zone.expiring', {
    ...ACCESS,
    payload: DnsZoneExpiringPayload,
    notice: { ...NOTICE, params: [...ZONE_PARAMS, 'removalAt'] },
    email: DNS_DOMAIN_EXPIRING_EMAIL,
  }),
  event('dns_zone.expired', {
    ...ACCESS,
    payload: DnsZonePayload,
    notice: { ...NOTICE, params: ZONE_PARAMS },
    email: DNS_DOMAIN_EXPIRED_EMAIL,
  }),
  event('dns_zone.records_left', {
    ...ACCESS,
    payload: DnsZoneRecordsLeftPayload,
    notice: { ...NOTICE, params: [...ZONE_PARAMS, 'records'] },
    email: DNS_RECORDS_LEFT_EMAIL,
  }),
  event('dns_zone.grant.created', GRANT),
  event('dns_zone.grant.updated', GRANT),
  event('dns_zone.grant.deleted', GRANT),
  event('dns_zone.record.created', RECORD),
  event('dns_zone.record.updated', RECORD),
  event('dns_zone.record.deleted', RECORD),
];
