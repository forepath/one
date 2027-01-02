import {
  absoluteName,
  type DnsProviderZone,
  hostName,
  type RegistrarDnsRecord,
  relativeName,
  unquoted,
} from '@forepath/decabill/backend/util-contributor-host';

import { DYNADOT_NAMESERVERS } from '../constants/dynadot.constants';
import type { DynadotGlue, DynadotRow } from '../types/dynadot.types';

export function isInUse(glue: DynadotGlue): boolean {
  return (glue.glue_type ?? '').toLowerCase() === 'dns';
}

export function zoneOf(name: string, delegated: boolean): DnsProviderZone {
  return { ref: name, name, status: delegated ? 'active' : 'pending', nameservers: [...DYNADOT_NAMESERVERS] };
}

export function toRecord(row: DynadotRow, zone: string): RegistrarDnsRecord {
  const type = (row.record_type ?? '').toUpperCase();
  const value = row.record_value1 ?? '';

  return {
    type,
    name: absoluteName(row.sub_host, zone),
    content: type === 'MX' || type === 'CNAME' ? hostName(value) : value,
    ttl: 1,
    priority: type === 'MX' ? Number(row.record_value2) : null,
    proxied: null,
    // Types the add-on does not manage (forwarding, email) keep their second value when the zone is written back.
    ...(type !== 'MX' && row.record_value2 ? { extra: row.record_value2 } : {}),
  } as RegistrarDnsRecord;
}

export function toRow(record: RegistrarDnsRecord & { extra?: string }, zone: string): DynadotRow {
  const second = record.type === 'MX' ? String(record.priority ?? 10) : record.extra;

  return {
    record_type: record.type.toLowerCase(),
    record_value1: record.type === 'TXT' ? unquoted(record.content) : record.content,
    ...(second ? { record_value2: second } : {}),
    ...(record.name === zone ? {} : { sub_host: relativeName(record.name, zone) }),
  };
}
