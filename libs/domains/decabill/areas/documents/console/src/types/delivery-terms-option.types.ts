import type { DeliveryTermsCode } from '@decabill/documents-api';

export interface DeliveryTermsOption {
  value: DeliveryTermsCode;
  label: string;
}

export type DocumentTermsSummaryLayout = 'card' | 'inline';
