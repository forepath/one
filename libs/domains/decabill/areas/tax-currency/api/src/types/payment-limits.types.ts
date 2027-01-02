/** Answered by whoever takes payments. */
export interface PaymentLimitsApi {
  /** The smallest amount in EUR that can be paid online. */
  minCheckoutPayment(): number;
}
