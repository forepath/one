/** What contributors see of a service plan. */
export interface ServicePlanInfo {
  readonly id: string;
  readonly name: string;
  readonly serviceTypeId: string | null;
  /** Missing when the plan has no service type. */
  readonly serviceType?: {
    readonly provider: string | null;
    readonly allowedProviders: readonly string[];
    readonly providerDefaults?: Record<string, string> | null;
  } | null;
  readonly billingIntervalType: string;
  readonly billingIntervalValue: number;
  readonly autoRecalculatePriceDaily: boolean;
  /** Net prices in EUR without margins. */
  readonly basePrice?: string;
  readonly firstBasePrice?: string | null;
  readonly providerConfigDefaults: Record<string, unknown>;
  readonly allowedProviders: string[];
  readonly isActive: boolean;
}
