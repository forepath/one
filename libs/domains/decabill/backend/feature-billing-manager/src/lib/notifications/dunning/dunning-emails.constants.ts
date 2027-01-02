import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { subject, asString } from '../utils/email-subject.utils';

export const DUNNING_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'dunning-notice': subject(
    'email.dunningNotice.subject',
    (ctx) => `${asString(ctx.levelName)} for invoice ${asString(ctx.invoiceNumber)}`,
    (ctx) => ({ levelName: asString(ctx.levelName), invoiceNumber: asString(ctx.invoiceNumber) }),
  ),
  'collection-case-file': subject(
    'email.collectionCaseFile.subject',
    (ctx) => `Collection case ${asString(ctx.caseNumber)}`,
    (ctx) => ({ caseNumber: asString(ctx.caseNumber) }),
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const DUNNING_EMAIL_ROUTING = {
  'dunning_notice.issued': NotificationRoutingGroup.PAYMENTS,
  'collection_case.submitted': null,
} as const;
