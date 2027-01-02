import {
  CUSTOMER_EMAILS,
  type CustomerEmailsApi,
  type EmailFormat,
  NOTIFICATIONS_API,
  type NotificationRoutingGroup,
  type NotificationsApi,
} from '@decabill/notifications-api';
import type {
  CustomerEventEmailDetails,
  EventEmailDetails,
  EventsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { IN_APP_DELIVERY, type InAppDelivery } from '@forepath/notification-delivery-api';
import { checkEventData, type EventDefinition, RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

function emailContext(
  details: EventEmailDetails | CustomerEventEmailDetails,
  { date }: EmailFormat<OutputLanguage>,
): Record<string, unknown> {
  if ('subscription' in details) {
    const { planName, context, subscription } = details;

    return { planName, ...context, ...(subscription.number ? { subscriptionNumber: subscription.number } : {}) };
  }

  return Object.fromEntries(
    Object.entries(details.context).map(([key, value]) => [key, value instanceof Date ? date(value) : value]),
  );
}

/** One call for everything that follows from an event: webhooks, messages in the consoles and the email. */
@Injectable()
export class ContributorEventsService implements EventsApi {
  private readonly logger = new Logger(ContributorEventsService.name);

  constructor(
    private readonly registrations: RegistrationSet,
    @Inject(NOTIFICATIONS_API) private readonly publisher: NotificationsApi,
    @Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>,
    @Optional() @Inject(IN_APP_DELIVERY) private readonly relay?: InAppDelivery,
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

    this.publisher.publish(type, checked, userId);

    if (definition && email) {
      this.sendEmail(definition, email).catch((error: Error) =>
        this.logger.warn(`The email of ${type} was not sent: ${error.message}`),
      );
    }
  }
  async resolve(type: string, data: Record<string, unknown>): Promise<void> {
    const key = this.registrations.event(type)?.notice?.resolveKey?.(data);

    if (key) await this.relay?.resolve(getTenantIdOrDefault(), key);
  }

  private async sendEmail(
    { type, email }: Pick<EventDefinition, 'type' | 'email'>,
    details: EventEmailDetails | CustomerEventEmailDetails,
  ): Promise<void> {
    if (!email) return;

    await this.emails.send({
      eventType: type,
      userId: 'subscription' in details ? details.subscription.userId : details.userId,
      routing: email.routing as NotificationRoutingGroup | null,
      templateKey: email.template,
      context: (format) => emailContext(details, format),
    });
  }
}
