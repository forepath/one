import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { asString, subject } from '../utils/email-subject.utils';

const invoiceParams = (ctx: Record<string, unknown>) => ({ invoiceNumber: asString(ctx.invoiceNumber) });

export const PAYMENTS_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'payment-succeeded': subject(
    'email.paymentSucceeded.subject',
    (ctx) => `Payment received for invoice ${asString(ctx.invoiceNumber)}`,
    invoiceParams,
  ),
  'payment-failed': subject(
    'email.paymentFailed.subject',
    (ctx) => `Payment failed for invoice ${asString(ctx.invoiceNumber)}`,
    invoiceParams,
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const PAYMENTS_EMAIL_ROUTING = {
  'payment.succeeded': NotificationRoutingGroup.PAYMENTS,
  'payment.failed': NotificationRoutingGroup.PAYMENTS,
} as const;
