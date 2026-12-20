import { IDENTITY_EMAIL_DISPATCHER, assertPatScopes, type IdentityEmailPublishInput } from '@forepath/identity/backend';
import {
  EmailNotificationDispatcherService,
  getTenantIdOrDefault,
  normalizeOutputLanguage,
  IDENTITY_EMAIL_EVENTS,
  IDENTITY_EMAIL_SUBJECTS,
  NotificationsModule,
  resolveEmailCompanyName,
  resolveEmailCompanyFrom,
  resolveIdentityEmailTemplateRoots,
} from '@forepath/shared/backend';
import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BILLING_EMAIL_EVENTS, BILLING_EMAIL_SUBJECTS } from '../email/billing-email-subject.constants';
import { resolveBillingEmailTemplateRoots } from '../email/resolve-billing-email-template-roots';
import { BILLING_MESSAGES } from '../i18n/billing-messages';
import { BILLING_NOTIFICATION_EVENTS } from '../notifications/billing-notification.events';
import { BILLING_QUEUE_NAME } from '../queue/billing-queue.constants';
import { BILLING_DEFAULT_LANGUAGE_KEY } from '../services/billing-output-language.service';
import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '../utils/billing-access.utils';

export const billingNotificationsModule = NotificationsModule.register({
  applicationId: 'decabill',
  scopeMode: 'tenant_id',
  controllerPath: 'admin/billing/webhooks',
  queueName: BILLING_QUEUE_NAME,
  eventCatalog: BILLING_NOTIFICATION_EVENTS,
  resolveScopeKey: () => getTenantIdOrDefault(),
  assertAdmin: (req) => {
    const userInfo = getUserFromRequest(req as RequestWithUser);

    ensureAdmin(userInfo);
    assertPatScopes(userInfo, 'webhooks:admin');
  },
  email: {
    templateRoots: [...resolveBillingEmailTemplateRoots(), ...resolveIdentityEmailTemplateRoots()],
    emailEventCatalog: [...BILLING_EMAIL_EVENTS, ...IDENTITY_EMAIL_EVENTS],
    subjectRegistry: { ...BILLING_EMAIL_SUBJECTS, ...IDENTITY_EMAIL_SUBJECTS },
    messages: BILLING_MESSAGES,
    resolveDefaultLanguage: () => process.env[BILLING_DEFAULT_LANGUAGE_KEY],
    resolveCompanyName: () => resolveEmailCompanyName(),
    resolveCompanyFrom: () => resolveEmailCompanyFrom(),
  },
});

/**
 * Preferred output language of an account for identity emails: its employee profile's language, else its customer
 * profile's language; null lets the email fall back to the tenant default. Failures never block the email.
 */
export async function resolveAccountOutputLanguage(
  dataSource: Pick<DataSource, 'query'>,
  userId: string | undefined,
): Promise<string | null> {
  if (!userId) {
    return null;
  }

  try {
    const rows: Array<{ language: string | null }> = await dataSource.query(
      `SELECT language, 0 AS priority FROM billing_employee_profiles WHERE user_id = $1 AND language IS NOT NULL
       UNION ALL
       SELECT language, 1 AS priority FROM billing_customer_profiles WHERE user_id = $1 AND language IS NOT NULL
       ORDER BY priority
       LIMIT 1`,
      [userId],
    );

    return normalizeOutputLanguage(rows[0]?.language) ?? null;
  } catch {
    return null;
  }
}

/**
 * Global bridge so BillingUsersAuthModule can inject IDENTITY_EMAIL_DISPATCHER.
 */
@Global()
@Module({
  imports: [billingNotificationsModule],
  providers: [
    {
      provide: IDENTITY_EMAIL_DISPATCHER,
      useFactory: (dispatcher: EmailNotificationDispatcherService, dataSource: DataSource) => ({
        publishEmail: async (input: IdentityEmailPublishInput): Promise<void> => {
          const language = await resolveAccountOutputLanguage(dataSource, input.userId);

          await dispatcher.publish({
            eventType: input.eventType,
            scopeKey: getTenantIdOrDefault(),
            to: input.to,
            templateKey: input.templateKey,
            templateContext: input.templateContext,
            ...(language ? { language } : {}),
          });
        },
      }),
      inject: [EmailNotificationDispatcherService, DataSource],
    },
  ],
  exports: [IDENTITY_EMAIL_DISPATCHER, billingNotificationsModule],
})
export class BillingIdentityEmailBridgeModule {}
