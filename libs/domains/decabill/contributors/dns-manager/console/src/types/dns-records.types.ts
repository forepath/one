/** Whose records a table shows: a grant of a service or a domain of the Domains page. */
export type DnsRecordTarget =
  | { kind: 'grant'; subscriptionId: string; itemId: string; grantId: string; adminMode: boolean }
  | { kind: 'domain'; domainId: string; adminMode: boolean };

export interface DnsRecordForm {
  type: string;
  name: string;
  content: string;
  ttl: number;
  priority: number | null;
  proxied: boolean;
}
