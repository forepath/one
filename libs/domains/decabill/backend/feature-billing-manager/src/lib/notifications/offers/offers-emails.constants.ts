import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { asString, subject } from '../utils/email-subject.utils';

const offerParams = (ctx: Record<string, unknown>) => ({ offerNumber: asString(ctx.offerNumber) });

export const OFFERS_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'offer-archived': subject(
    'email.offerArchived.subject',
    (ctx) => `Your offer ${asString(ctx.offerNumber)} is ready`,
    offerParams,
  ),
  'offer-accepted-confirmation': subject(
    'email.offerAcceptedConfirmation.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} accepted`,
    offerParams,
  ),
  'offer-declined-confirmation': subject(
    'email.offerDeclinedConfirmation.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} declined`,
    offerParams,
  ),
  'offer-revoked': subject(
    'email.offerRevoked.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} withdrawn`,
    offerParams,
  ),
  'offer-expired': subject(
    'email.offerExpired.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} expired`,
    offerParams,
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const OFFERS_EMAIL_ROUTING = {
  'offer.archived': NotificationRoutingGroup.SALES,
  'offer.accepted': NotificationRoutingGroup.SALES,
  'offer.declined': NotificationRoutingGroup.SALES,
  'offer.revoked': NotificationRoutingGroup.SALES,
  'offer.expired': NotificationRoutingGroup.SALES,
} as const;
