/** Somebody has come back from the payment provider. Each return is an object of its own. */
export interface PaymentSetupReturn {
  readonly isCanceled: boolean;
}
