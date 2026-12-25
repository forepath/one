import { Injectable } from '@nestjs/common';

import { ServicePlanEntity } from '../entities/service-plan.entity';

export interface PricingResult {
  basePrice: number;
  marginPercent: number;
  marginFixed: number;
  totalPrice: number;
}

@Injectable()
export class PricingService {
  /**
   * Customer price per period: base + base × margin % + fixed margin. `basePriceOverride` is the server type
   * infrastructure base; customer cloud pricing views ignore it (the customer pays the provider directly).
   */
  calculate(plan: ServicePlanEntity, basePriceOverride?: number): PricingResult {
    const override = plan.pricingVariant === 'customer_cloud' ? undefined : basePriceOverride;
    const basePrice = override ?? this.parseNumeric(plan.basePrice);
    const marginPercent = this.parseNumeric(plan.marginPercent);
    const marginFixed = this.parseNumeric(plan.marginFixed);
    const totalPrice = basePrice + basePrice * (marginPercent / 100) + marginFixed;

    return {
      basePrice,
      marginPercent,
      marginFixed,
      totalPrice,
    };
  }

  private parseNumeric(value?: string): number {
    if (!value) {
      return 0;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : 0;
  }
}
