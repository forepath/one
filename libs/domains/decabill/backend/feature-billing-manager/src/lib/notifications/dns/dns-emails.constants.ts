import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { subject, asString } from '../utils/email-subject.utils';

export const DNS_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'customer-dns-account-locked': subject(
    'email.customerDnsAccountLocked.subject',
    (ctx) => `Your DNS account ${asString(ctx.accountName)} was locked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-dns-account-unlocked': subject(
    'email.customerDnsAccountUnlocked.subject',
    (ctx) => `Your DNS account ${asString(ctx.accountName)} was unlocked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-dns-account-invalid': subject(
    'email.customerDnsAccountInvalid.subject',
    (ctx) => `DNS account credentials rejected: ${asString(ctx.accountName)}`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const DNS_EMAIL_ROUTING = {
  'customer_dns_account.verification_failed': NotificationRoutingGroup.SERVICE,
  'customer_dns_account.locked': NotificationRoutingGroup.SERVICE,
  'customer_dns_account.unlocked': NotificationRoutingGroup.SERVICE,
} as const;
