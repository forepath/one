import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { subject, asString } from '../utils/email-subject.utils';

export const CLOUD_ACCOUNTS_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'customer-cloud-account-locked': subject(
    'email.customerCloudAccountLocked.subject',
    (ctx) => `Your cloud account ${asString(ctx.accountName)} was locked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-cloud-account-unlocked': subject(
    'email.customerCloudAccountUnlocked.subject',
    (ctx) => `Your cloud account ${asString(ctx.accountName)} was unlocked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-cloud-account-invalid': subject(
    'email.customerCloudAccountInvalid.subject',
    (ctx) => `Cloud account credentials rejected: ${asString(ctx.accountName)}`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-cloud-server-left': subject(
    'email.customerCloudServerLeft.subject',
    (ctx) => `Server left in your cloud account: ${asString(ctx.accountName)}`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const CLOUD_ACCOUNTS_EMAIL_ROUTING = {
  'customer_cloud_account.verification_failed': NotificationRoutingGroup.SERVICE,
  'customer_cloud_account.locked': NotificationRoutingGroup.SERVICE,
  'customer_cloud_account.unlocked': NotificationRoutingGroup.SERVICE,
  'subscription.service.left_in_customer_cloud': NotificationRoutingGroup.SERVICE,
} as const;
