import type { DnsDomainDetail } from '../types/dns-domains.types';
import type { DnsRecordInput } from '../types/dns-manager.types';
import type { DnsRecordForm, DnsRecordTarget } from '../types/dns-records.types';

export function emptyDnsRecordForm(): DnsRecordForm {
  return { type: 'A', name: '', content: '', ttl: 1, priority: null, proxied: false };
}

/** Record request (priority only for MX / SRV, proxying only for A / AAAA / CNAME). */
export function toDnsRecordInput(form: DnsRecordForm): DnsRecordInput {
  const needsPriority = form.type === 'MX' || form.type === 'SRV';
  const proxiable = form.type === 'A' || form.type === 'AAAA' || form.type === 'CNAME';

  return {
    type: form.type,
    name: form.name.trim() || '@',
    content: form.content.trim(),
    ttl: Number(form.ttl) || 1,
    ...(needsPriority ? { priority: form.priority === null ? null : Number(form.priority) } : {}),
    ...(proxiable ? { proxied: form.proxied } : {}),
  };
}

/** Record types offered: provider types, without NS for subdomains. */
export function dnsRecordTypesFor(subdomain: boolean, providerTypes: readonly string[]): string[] {
  return providerTypes.filter((type) => !(subdomain && type === 'NS'));
}

/** Whose records the page of a domain shows. Null: a subdomain whose service has no server. */
export function dnsDomainRecordTarget(domain: DnsDomainDetail, adminMode: boolean): DnsRecordTarget | null {
  if (domain.type === 'own') return { kind: 'domain', domainId: domain.id, adminMode };

  const holder = domain.services[0];

  return holder?.subscriptionId && holder.itemId
    ? {
        kind: 'grant',
        subscriptionId: holder.subscriptionId,
        itemId: holder.itemId,
        grantId: domain.id,
        adminMode: false,
      }
    : null;
}

export const isSameDnsRecordTarget = (a: DnsRecordTarget | null, b: DnsRecordTarget | null): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
