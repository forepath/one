import type {
  DnsProviderRecord,
  DnsProviderRecordInput,
  DnsProviderZone,
  DnsZoneDnssec,
  DnsZoneStatus,
} from '@forepath/decabill/backend/util-contributor-host';

import type { CloudflareDnssec, CloudflareRecord, CloudflareZone } from '../types/cloudflare.types';

function mapZoneStatus(status: string | undefined): DnsZoneStatus {
  switch (status) {
    case 'active':
      return 'active';
    case 'pending':
    case 'initializing':
      return 'pending';
    default:
      return 'error';
  }
}

export function mapZone(zone: CloudflareZone): DnsProviderZone {
  return {
    ref: zone.id,
    name: zone.name.toLowerCase(),
    status: mapZoneStatus(zone.status),
    nameservers: Array.isArray(zone.name_servers) ? zone.name_servers.map((ns) => ns.toLowerCase()) : [],
  };
}

export function mapDnssec(dnssec: CloudflareDnssec): DnsZoneDnssec {
  const { key_tag: keyTag, algorithm, digest_type: digestType, digest, public_key: publicKey } = dnssec;

  return {
    enabled: dnssec.status === 'active' || dnssec.status === 'pending',
    ds:
      keyTag && algorithm && digestType && digest
        ? {
            keyTag,
            algorithm: Number(algorithm),
            digestType: Number(digestType),
            digest: digest.toUpperCase(),
            ...(publicKey ? { publicKey } : {}),
          }
        : null,
  };
}

export function mapRecord(record: CloudflareRecord): DnsProviderRecord {
  let content = record.content;

  if (record.type === 'SRV' && record.data) {
    content = `${record.data.weight ?? 0} ${record.data.port ?? 0} ${record.data.target ?? ''}`;
  } else if (record.type === 'CAA' && record.data) {
    content = `${record.data.flags ?? 0} ${record.data.tag ?? ''} "${record.data.value ?? ''}"`;
  }

  return {
    id: record.id,
    type: record.type,
    name: record.name.toLowerCase().replace(/\.$/, ''),
    content,
    ttl: record.ttl,
    priority: record.priority ?? null,
    proxied: typeof record.proxied === 'boolean' ? record.proxied : null,
  };
}

export function toPayload(input: DnsProviderRecordInput): Record<string, unknown> {
  const proxiable = input.type === 'A' || input.type === 'AAAA' || input.type === 'CNAME';
  const payload: Record<string, unknown> = {
    type: input.type,
    name: input.name,
    ttl: input.ttl,
    ...(proxiable ? { proxied: input.proxied === true } : {}),
  };

  if (input.type === 'SRV') {
    const [weight, port, target] = input.content.split(/\s+/);

    payload['data'] = {
      priority: input.priority ?? 0,
      weight: Number(weight),
      port: Number(port),
      target,
    };
  } else if (input.type === 'CAA') {
    const match = /^(\d+)\s+(\S+)\s+"(.*)"$/.exec(input.content);

    payload['data'] = { flags: Number(match?.[1] ?? 0), tag: match?.[2] ?? 'issue', value: match?.[3] ?? '' };
  } else {
    payload['content'] = input.content;

    if (input.type === 'MX') {
      payload['priority'] = input.priority ?? 10;
    }
  }

  return payload;
}
