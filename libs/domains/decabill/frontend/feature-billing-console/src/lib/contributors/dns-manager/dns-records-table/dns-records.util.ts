import type { Observable } from 'rxjs';

import type { DnsRecord, DnsRecordInput } from '../dns-manager.types';

/** Where a records table reads and writes: a grant of a service or a domain of the Domains page. */
export interface DnsRecordSource {
  list(): Observable<DnsRecord[]>;
  create(input: DnsRecordInput): Observable<unknown>;
  update(recordId: string, input: DnsRecordInput): Observable<unknown>;
  delete(recordId: string): Observable<unknown>;
}

export interface DnsRecordForm {
  type: string;
  name: string;
  content: string;
  ttl: number;
  priority: number | null;
  proxied: boolean;
}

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
