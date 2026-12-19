import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { BillingDocumentBranding } from '../../services/billing-document-branding-config.service';

export interface ProjectEffortReportEntryView {
  period: string;
  duration: string;
  description: string;
  ticket: string;
  billingStatus: string;
}

export interface ProjectTravelReportEntryView {
  period: string;
  vehicle: string;
  route: string;
  purpose: string;
  distance: string;
  duration: string;
  billingStatus: string;
}

export interface ProjectEffortReportViewModel {
  /** Output language of the report (labels, dates, numbers); English when absent. */
  lang?: OutputLanguage;
  title: string;
  companyName: string;
  projectName: string;
  rangeLabel: string;
  invoiceNumber?: string;
  entries: ProjectEffortReportEntryView[];
  totalDuration: string;
  /** Business trips billed / reported with the time (effort report); absent or empty for time-only reports. */
  trips?: ProjectTravelReportEntryView[];
  totalTravelDistance?: string;
  totalTravelDuration?: string;
  authenticityShortSha?: string;
  /** Logo and accent color; filled in by the template service when absent. */
  branding?: BillingDocumentBranding;
}
