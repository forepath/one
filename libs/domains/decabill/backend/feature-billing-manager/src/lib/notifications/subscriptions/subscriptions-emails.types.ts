export interface SubscriptionCreatedEmailOptions {
  billInAdvance?: boolean;
  /** Prices in the currency of the subscription. */
  addons?: Array<{ name: string; periodPrice?: number }>;
  /** Gross prices of the plan, when it has a setup fee or its own price for the first period. */
  startPrices?: { setupFee?: number; firstPrice?: number; firstPeriodEndsAt?: Date; renewalPrice?: number };
}

export interface PriceChangeEmail {
  tenantId: string;
  userId: string;
  runDate: string;
  withdrawalPeriodDays: number;
  changes: Array<{
    subscriptionNumber?: string;
    productName: string;
    oldNet: number;
    oldTax: number;
    oldTotal: number;
    newNet: number;
    newTax: number;
    newTotal: number;
    /** Currency of the subscription, EUR without one. */
    currency?: string;
  }>;
}
