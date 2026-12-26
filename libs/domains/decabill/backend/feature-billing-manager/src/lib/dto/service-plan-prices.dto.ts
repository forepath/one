/** Stored price of one combination a plan can be ordered in (administrators only; EUR, net). */
export class ServicePlanPriceVariantDto {
  providerId!: string;
  region!: string;
  serverType!: string;
  /** Monthly provider price in EUR, without margins. */
  basePrice!: number;
  /** Price per billing period including the plan's margins. */
  periodPrice!: number;
  /** Provider list price in `providerCurrency`. */
  providerPrice!: number | null;
  providerCurrency!: string | null;
  /** False when the provider did not list the combination in the last run. */
  isAvailable!: boolean;
  /** False when only existing subscriptions use the combination. */
  isOrderable!: boolean;
  /** Day (YYYY-MM-DD) of the last run that confirmed the price. */
  runDate!: string;
}

export class ServicePlanPriceChangeVariantDto {
  providerId!: string;
  region!: string;
  serverType!: string;
  /** Monthly base price in EUR before and after the run (null: not priced yet). */
  oldBasePrice!: number | null;
  newBasePrice!: number;
  isAvailable!: boolean;
  isOrderable!: boolean;
}

export class ServicePlanPriceChangeSubscriptionDto {
  subscriptionId!: string;
  subscriptionNumber?: string;
  /** Currency of the prices. */
  currency!: string;
  /** Net price per billing period including add-ons. */
  oldPeriodPriceNet!: number;
  newPeriodPriceNet!: number;
}

/** What the next daily price recalculation would change on a plan. */
export class ServicePlanPriceChangeDto {
  planId!: string;
  planName!: string;
  oldBasePrice!: number | null;
  newBasePrice!: number | null;
  oldPeriodPriceNet!: number;
  newPeriodPriceNet!: number;
  variants!: ServicePlanPriceChangeVariantDto[];
  subscriptions!: ServicePlanPriceChangeSubscriptionDto[];
}
