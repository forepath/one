import type { IdentityEmailPublishInput, IIdentityEmailDispatcher } from '@forepath/identity/backend';
import { EMAIL_DELIVERY, type EmailDelivery, INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { Inject, Injectable } from '@nestjs/common';

/** Sends the emails of the sign-in. */
@Injectable()
export class IdentityEmailsService implements IIdentityEmailDispatcher {
  constructor(@Inject(EMAIL_DELIVERY) private readonly emails: EmailDelivery) {}

  async publishEmail({ eventType, to, templateKey, templateContext }: IdentityEmailPublishInput): Promise<void> {
    await this.emails.publish({ eventType, scopeKey: INSTANCE_SCOPE_KEY, to, templateKey, templateContext });
  }
}
