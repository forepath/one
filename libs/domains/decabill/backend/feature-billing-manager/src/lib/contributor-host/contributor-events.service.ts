import type {
  CustomerEventEmailDetails,
  EventEmailDetails,
  EventsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault, InAppNotificationRelayService } from '@forepath/shared/backend';
import { checkEventData, RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { BillingEmailPublisher } from '../email/billing-email.publisher';
import { type BillingNotificationEventType } from '../notifications/billing-notification.events';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';

/** One call for everything that follows from an event: webhooks, messages in the consoles and the email. */
@Injectable()
export class ContributorEventsService implements EventsApi {
  private readonly logger = new Logger(ContributorEventsService.name);

  constructor(
    private readonly registrations: RegistrationSet,
    private readonly publisher: BillingNotificationPublisher,
    private readonly emails: BillingEmailPublisher,
    @Optional() private readonly relay?: InAppNotificationRelayService,
  ) {}

  publish(
    type: string,
    data: Record<string, unknown>,
    userId?: string,
    email?: EventEmailDetails | CustomerEventEmailDetails,
  ): void {
    const definition = this.registrations.event(type);
    const { data: checked, problems } = definition ? checkEventData(definition, data) : { data, problems: [] };

    if (problems.length > 0) this.logger.error(`The event ${type} has wrong fields: ${problems.join('; ')}`);

    this.publisher.publish(type as BillingNotificationEventType, checked, userId);

    if (definition && email) {
      this.emails
        .publishDeclaredEvent(definition, email)
        .catch((error: Error) => this.logger.warn(`The email of ${type} was not sent: ${error.message}`));
    }
  }
  async resolve(type: string, data: Record<string, unknown>): Promise<void> {
    const key = this.registrations.event(type)?.notice?.resolveKey?.(data);

    if (key) await this.relay?.resolve(getTenantIdOrDefault(), key);
  }
}
