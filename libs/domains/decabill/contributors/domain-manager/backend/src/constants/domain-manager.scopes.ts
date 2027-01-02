import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/**
 * Domains: read = own domains, availability and endings, write = change settings (nameservers, lock, DNSSEC, contacts of
 * a domain), renew and retry. The transfer code is only shown in a signed-in session. Domain contacts: personal data of
 * domain owners. Admin = those of every customer.
 */
export const DOMAIN_SCOPES = [
  ...defineScopes('domains', ['read', 'write', 'admin']),
  ...defineScopes('domain_contacts', ['read', 'write', 'admin']),
] as const;
