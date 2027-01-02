import { TaxCategory } from '@decabill/tax-currency-api';

import type { ServicePlanEntity } from '../entities/service-plan.entity';

export function resolvePlanTaxCategory(plan: Pick<ServicePlanEntity, 'taxCategory'>): TaxCategory {
  return plan.taxCategory ?? TaxCategory.STANDARD;
}
