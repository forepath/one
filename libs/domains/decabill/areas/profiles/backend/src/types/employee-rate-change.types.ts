import type { CurrencyPrice } from '@decabill/profiles-api';

import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

/** What a request changes about the rate of an employee. */
export interface EmployeeRateChange {
  /** The request names a rate. */
  touched: boolean;
  columns: Partial<Pick<EmployeeProfileEntity, 'hourlyCostRateNet' | 'hourlyCostRateCurrency'>>;
  /** Rates in other currencies. Missing keeps the stored ones. */
  prices?: CurrencyPrice[];
  currency: string;
}
