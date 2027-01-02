import type { AddressEmail, AddressEmailsApi } from '@forepath/decabill/backend/util-contributor-host';
import { EMAIL_DELIVERY, type EmailDelivery } from '@forepath/notification-delivery-api';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

/** Sends declared emails to an exact address through the usual queue. The routing of the customer does not apply. */
@Injectable()
export class AddressEmailsService implements AddressEmailsApi {
  constructor(
    private readonly registrations: RegistrationSet,
    @Inject(EMAIL_DELIVERY) private readonly emails: EmailDelivery,
  ) {}

  async send(eventType: string, { to, language, correlationId, context }: AddressEmail): Promise<void> {
    const template = this.registrations.event(eventType)?.email?.template;

    if (!template) throw new Error(`The event ${eventType} declares no email`);

    await this.emails.publish({
      to,
      eventType,
      templateKey: template,
      language,
      correlationId,
      templateContext: context,
      scopeKey: getTenantIdOrDefault(),
    });
  }
}
