import { IDENTITY_EMAIL_DISPATCHER, type IdentityEmailPublishInput } from '@forepath/identity/backend';
import { EMAIL_DELIVERY, type EmailDelivery } from '@forepath/notification-delivery-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { normalizeOutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';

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
  providers: [
    {
      provide: IDENTITY_EMAIL_DISPATCHER,
      useFactory: (emails: EmailDelivery, dataSource: DataSource) => ({
        publishEmail: async (input: IdentityEmailPublishInput): Promise<void> => {
          const language = await resolveAccountOutputLanguage(dataSource, input.userId);

          await emails.publish({
            eventType: input.eventType,
            scopeKey: getTenantIdOrDefault(),
            to: input.to,
            templateKey: input.templateKey,
            templateContext: input.templateContext,
            ...(language ? { language } : {}),
          });
        },
      }),
      inject: [EMAIL_DELIVERY, DataSource],
    },
  ],
  exports: [IDENTITY_EMAIL_DISPATCHER],
})
export class BillingIdentityEmailBridgeModule {}
