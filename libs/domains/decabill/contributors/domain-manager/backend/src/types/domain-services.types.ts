import type {
  DomainRegistrarApi,
  ProvisioningCredentials,
  RegistrarCapabilities,
  RegistrarContactField,
  ServicePlanInfo,
} from '@forepath/decabill/backend/util-contributor-host';

export type DomainEventType =
  | 'domain.activated'
  | 'domain.failed'
  | 'domain.renewed'
  | 'domain.renewal_failed'
  | 'domain.expiring'
  | 'domain.expired'
  | 'domain.verification_required'
  | 'domain.transfer_out'
  | 'domain.ended';

/** Who does something: a customer with the own domains, or staff with those of all customers. */
export interface DomainActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface DomainContract {
  /** The subscription is running, whether it was cancelled or not. */
  running: boolean;
  /** End of a cancelled subscription. */
  endsAt: Date | null;
}

export interface DomainContractState extends DomainContract {
  suspended: boolean;
  /** Staff has to confirm the order first. */
  unconfirmed: boolean;
}

/** What orders and price lists read of a plan. */
export type DomainPlan = Pick<
  ServicePlanInfo,
  | 'id'
  | 'name'
  | 'serviceType'
  | 'providerConfigDefaults'
  | 'allowedProviders'
  | 'autoRecalculatePriceDaily'
  | 'basePrice'
  | 'firstBasePrice'
>;

/** A registrar with the credentials of the account a domain is in. */
export interface DomainRegistrarAccess {
  api: DomainRegistrarApi;
  credentials: ProvisioningCredentials;
}

export type DomainRegistrarMethod = Exclude<keyof DomainRegistrarApi, 'listTlds'>;

/** What the registrar can change for a domain. */
export type DomainCapabilities = Omit<RegistrarCapabilities, 'register' | 'transferIn' | 'renewal'>;

/** A TLD at one registrar; prices in EUR for a year, null when unknown. */
export interface DomainTldOffer {
  providerId: string;
  tld: string;
  register: number | null;
  renew: number | null;
  transfer: number | null;
  capabilities: RegistrarCapabilities;
  contactFields: readonly RegistrarContactField[];
}
