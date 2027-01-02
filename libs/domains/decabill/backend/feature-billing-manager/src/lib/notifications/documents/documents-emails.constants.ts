import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { asString, subject } from '../utils/email-subject.utils';

const documentParams = (ctx: Record<string, unknown>) => ({
  documentNumber: asString(ctx.documentNumber),
  documentTitle: asString(ctx.documentTitle),
});

export const DOCUMENTS_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'document-signature-requested': subject(
    'documents.email.signatureRequested.subject',
    (ctx) => `Please sign: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-signature-reminder': subject(
    'documents.email.signatureReminder.subject',
    (ctx) => `Reminder: please sign ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-signing-code': subject(
    'documents.email.signingCode.subject',
    (ctx) => `Your signing code for ${asString(ctx.documentNumber)}`,
    documentParams,
  ),
  'document-completed': subject(
    'documents.email.completed.subject',
    (ctx) => `Signed by all parties: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-declined': subject(
    'documents.email.declined.subject',
    (ctx) => `Signature declined: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-voided': subject(
    'documents.email.voided.subject',
    (ctx) => `Document withdrawn: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-expired': subject(
    'documents.email.expired.subject',
    (ctx) => `Document expired: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const DOCUMENTS_EMAIL_ROUTING = {
  'document.signature_requested': NotificationRoutingGroup.DOCUMENTS,
  'document.signature_reminder': NotificationRoutingGroup.DOCUMENTS,
  'document.signing_code': null,
  'document.completed': NotificationRoutingGroup.DOCUMENTS,
  'document.declined': NotificationRoutingGroup.DOCUMENTS,
  'document.voided': NotificationRoutingGroup.DOCUMENTS,
  'document.expired': NotificationRoutingGroup.DOCUMENTS,
} as const;
