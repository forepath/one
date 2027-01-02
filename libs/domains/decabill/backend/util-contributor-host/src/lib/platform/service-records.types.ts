import type {
  AddonImplementationType,
  ProvisioningStatus,
  SubscriptionAddonStatus,
  SubscriptionStatus,
} from './service-status.types';

/** What contributors see of a plan. */
export interface PlanRecord {
  readonly id: string;
  readonly name: string;
  readonly serviceTypeId: string | null;
  readonly serviceType?: ServiceTypeRecord | null;
  readonly providerConfigDefaults: Record<string, unknown>;
  /** The prices follow the provider. */
  readonly autoRecalculatePriceDaily?: boolean;
}

export interface ServiceTypeRecord {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  /** Credentials and presets of the operator. Secrets. */
  readonly providerDefaults?: Record<string, string> | null;
}

/** What contributors see of a subscription. */
export interface SubscriptionRecord {
  readonly id: string;
  readonly number: string;
  readonly userId: string;
  readonly planId: string;
  readonly plan?: PlanRecord;
  readonly status: SubscriptionStatus;
  readonly currency: string;
  readonly currentPeriodEnd?: Date;
  /** When a cancelled subscription ends. */
  readonly cancelEffectiveAt?: Date;
  readonly createdAt: Date;
}

/** What contributors see of a service, for example a server of a customer. */
export interface ServiceRecord {
  readonly id: string;
  readonly subscriptionId: string;
  readonly subscription?: SubscriptionRecord;
  readonly serviceTypeId: string | null;
  readonly serviceType?: ServiceTypeRecord | null;
  readonly configSnapshot: Record<string, unknown>;
  readonly provisioningStatus: ProvisioningStatus;
  readonly provisionedAt?: Date;
  /** Id of the server at the provider. */
  readonly providerReference?: string | null;
  /** Set when the server runs in an account of the customer. */
  readonly customerCloudAccountId?: string | null;
  /** Set when the service ended and its server stayed in the account of the customer. */
  readonly leftInCustomerCloudAt?: Date | null;
  readonly hostname?: string;
  readonly dnsZoneId?: string | null;
  readonly displayName?: string | null;
  /** Last known state from the provider, for example `status` and `publicIp`. No secrets. */
  readonly serverInfoSnapshot?: Record<string, unknown>;
  /** A secret. Use {@link NodeExecutionApi} to run commands. */
  readonly sshPrivateKey?: string;
  readonly suspendedAt?: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** An add-on as the administrators have set it up. */
export interface AddonRecord {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly implementationType: AddonImplementationType;
  readonly moduleKey?: string | null;
  readonly configDefaultValues?: Record<string, string>;
  readonly isActive: boolean;
}

/** An add-on of one subscription. */
export interface SubscriptionAddonRecord {
  readonly id: string;
  readonly subscriptionId: string;
  readonly addonId: string;
  readonly addon?: AddonRecord;
  readonly status: SubscriptionAddonStatus;
  readonly configSnapshot?: Record<string, unknown>;
  readonly activatedAt?: Date | null;
}

/** An account at a provider that a customer has connected, without its credentials. */
export interface CustomerProviderAccountRecord {
  readonly id: string;
  readonly userId: string;
  readonly providerId: string;
  readonly isActive: boolean;
}

/** What contributors see of an order in the shop. */
export interface ArticleOrderRecord {
  readonly id: string;
  readonly orderNumber: string;
}
