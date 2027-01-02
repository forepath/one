/** What to do with the form: assign a domain the customer has, or add one (at the operator's DNS or in an account). */
export type DnsOwnDomainValue =
  | { kind: 'existing'; domainId: string }
  | { kind: 'new'; name: string; dnsAccountId: string | null };

/** Kind of domain added from the DNS tab's "+" button. */
export type DnsAddKind = 'subdomain' | 'own' | 'grant';

/** Finds the domain that was just added in the overview that is loaded afterwards. */
export type DnsAddedDomain = { grantId: string } | { domainId: string };
