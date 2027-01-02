import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { asString, subject } from '../utils/email-subject.utils';

const invoiceParams = (ctx: Record<string, unknown>) => ({ invoiceNumber: asString(ctx.invoiceNumber) });
const creditNoteParams = (ctx: Record<string, unknown>) => ({
  creditNoteNumber: asString(ctx.creditNoteNumber),
  invoiceNumber: asString(ctx.invoiceNumber),
});

export const INVOICES_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'invoice-issued': subject(
    'email.invoiceIssued.subject',
    (ctx) => `Your invoice ${asString(ctx.invoiceNumber)} is ready`,
    invoiceParams,
  ),
  'invoice-voided': subject(
    'email.invoiceVoided.subject',
    (ctx) => `Credit note ${asString(ctx.creditNoteNumber)} for invoice ${asString(ctx.invoiceNumber)}`,
    creditNoteParams,
  ),
  'invoice-partial-credit': subject(
    'email.invoicePartialCredit.subject',
    (ctx) => `Credit note ${asString(ctx.creditNoteNumber)} for invoice ${asString(ctx.invoiceNumber)}`,
    creditNoteParams,
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const INVOICES_EMAIL_ROUTING = {
  'invoice.issued': NotificationRoutingGroup.INVOICING,
  'invoice.voided': NotificationRoutingGroup.INVOICING,
  'invoice.partial_credit_issued': NotificationRoutingGroup.INVOICING,
} as const;
