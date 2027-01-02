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
}

export interface ServiceTypeRecord {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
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
