import type { AddressEmail, AddressEmailsApi } from '@forepath/decabill/backend/util-contributor-host';
import { EmailNotificationDispatcherService } from '@forepath/shared/backend';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';

/** Sends declared emails to an exact address through the usual queue. The routing of the customer does not apply. */
@Injectable()
export class AddressEmailsService implements AddressEmailsApi {
  constructor(
    private readonly registrations: RegistrationSet,
    private readonly dispatcher: EmailNotificationDispatcherService,
  ) {}

  async send(eventType: string, { to, language, correlationId, context }: AddressEmail): Promise<void> {
    const template = this.registrations.event(eventType)?.email?.template;

    if (!template) throw new Error(`The event ${eventType} declares no email`);

    await this.dispatcher.publish({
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
