import type { DeliveryTermsCode } from '../constants/document-terms.constants';

/**
 * Template-driven form model for payment / delivery terms. Empty strings mean "inherit"
 * (service plan → global default); they are sent as `null`.
 */
export interface DocumentTermsFormModel {
  paymentDueDays: string | number | null;
  deliveryTermsCode: DeliveryTermsCode | '';
  deliveryTermsPlace: string;
  deliveryTermsText: string;
}
