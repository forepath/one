import { IDENTITY_EMAIL_DISPATCHER, type IdentityEmailPublishInput } from '@forepath/identity/backend';
import { EMAIL_DELIVERY, type EmailDelivery, INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { Global, Module } from '@nestjs/common';

/** Sends the emails of the sign-in. */
@Global()
@Module({
  providers: [
    {
      provide: IDENTITY_EMAIL_DISPATCHER,
      useFactory: (emails: EmailDelivery) => ({
        publishEmail: async (input: IdentityEmailPublishInput): Promise<void> => {
          await emails.publish({
            eventType: input.eventType,
            scopeKey: INSTANCE_SCOPE_KEY,
            to: input.to,
            templateKey: input.templateKey,
            templateContext: input.templateContext,
          });
        },
      }),
      inject: [EMAIL_DELIVERY],
    },
  ],
  exports: [IDENTITY_EMAIL_DISPATCHER],
})
export class IdentityEmailBridgeModule {}
