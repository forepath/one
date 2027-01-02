import type {
  DOMAIN_ACTIONS,
  DOMAIN_ERROR_CODES,
  DOMAIN_OPERATION_KINDS,
  DOMAIN_STATUSES,
} from '../constants/domain-manager.constants';

export type DomainAction = (typeof DOMAIN_ACTIONS)[number];

export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

/** `zone`: our DNS zone and its nameservers; `external`: nameservers named by the customer. */
export type DomainNameserverMode = 'zone' | 'external';

/** Steps after the domain is ours. `kept`: the zone exists, the domain still uses its old nameservers. */
export type DomainZoneState = 'none' | 'pending' | 'kept' | 'ready' | 'blocked';

export type DomainOperationKind = (typeof DOMAIN_OPERATION_KINDS)[number];

/** `unclear`: the registrar may have executed it; it is looked up and never sent again blindly. */
export type DomainOperationStatus = 'sending' | 'waiting' | 'succeeded' | 'failed' | 'unclear';

export type DomainErrorKey = keyof typeof DOMAIN_ERROR_CODES;
