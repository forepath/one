/** A billing period, or the part of it, that a charge covers. */
export interface PromotionChargePeriod {
  start: Date;
  end: Date;
  /** End of the whole period. */
  periodEnd: Date;
  /** Prices of a period that this part costs: 1 for a whole one. */
  units: number;
}
