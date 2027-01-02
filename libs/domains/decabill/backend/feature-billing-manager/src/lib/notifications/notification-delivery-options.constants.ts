import { EMAIL_ATTACHMENT_SOURCE } from '@decabill/notifications-api';
import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { assertPatScopes } from '@forepath/identity/backend';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { resolveBillingEmailTemplateRoots } from '../email/resolve-billing-email-template-roots';
import { BILLING_MESSAGES } from '../i18n/billing-messages';
import { BILLING_DEFAULT_LANGUAGE_KEY } from '../services/billing-output-language.service';

import { BILLING_EMAIL_EVENTS } from './billing-email.events';
import { BILLING_NOTIFICATION_EVENTS } from './billing-notification.events';
import { BILLING_EMAIL_SUBJECTS } from './notification-catalogs.constants';

/** What the application tells the area `notification-delivery`, until the business areas bring their events themselves. */
export const BILLING_NOTIFICATION_DELIVERY = {
  applicationId: 'decabill',
  scopeMode: 'tenant_id' as const,
  controllerPath: 'admin/billing/webhooks',
  eventCatalog: BILLING_NOTIFICATION_EVENTS,
  resolveScopeKey: () => getTenantIdOrDefault(),
  runInScope: runWithTenantId,
  assertAdmin: (request: object): void => {
    const user = getUserFromRequest(request as RequestWithUser);

    ensureAdmin(user);
    assertPatScopes(user, 'webhooks:admin');
  },
  userIdOf: (request: object): string | undefined => {
    const { isApiKeyAuth, userId } = getUserFromRequest(request as RequestWithUser);

    return isApiKeyAuth ? undefined : userId;
  },
  attachments: EMAIL_ATTACHMENT_SOURCE,
  historyWritesPerMinute: 120,
  email: {
    templateRoots: resolveBillingEmailTemplateRoots(),
    emailEventCatalog: BILLING_EMAIL_EVENTS,
    subjectRegistry: BILLING_EMAIL_SUBJECTS,
    messages: BILLING_MESSAGES,
    resolveDefaultLanguage: () => process.env[BILLING_DEFAULT_LANGUAGE_KEY],
  },
};
