import type { PaymentLimitsApi } from '@decabill/tax-currency-api';
import { Injectable } from '@nestjs/common';

import { getMinCheckoutPaymentAmount } from '../../constants/payment-amount.constants';

/** Tells the area tax-currency from which amount on customers can pay online. Goes with the area payments. */
@Injectable()
export class PaymentLimitsService implements PaymentLimitsApi {
  minCheckoutPayment(): number {
    return getMinCheckoutPaymentAmount();
  }
}
