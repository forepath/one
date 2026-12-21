import {
  INSTANCE_SCOPE_KEY,
  IDENTITY_EMAIL_EVENTS,
  IDENTITY_EMAIL_MESSAGES,
  IDENTITY_EMAIL_SUBJECTS,
  InAppNotificationsModule,
  MessageCatalog,
  NotificationsModule,
  resolveEmailCompanyName,
  resolveEmailCompanyFrom,
  resolveIdentityEmailTemplateRoots,
} from '@forepath/shared/backend';
import { Module } from '@nestjs/common';

import { AgenstraInAppNotificationRecipientsModule } from '../notifications/agenstra-in-app-notification.recipients';
import { AGENSTRA_NOTIFICATION_EVENTS } from '../notifications/agenstra-notification.events';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { assertNotificationAdmin } from '../notifications/assert-notification-admin.util';

export const AGENSTRA_CONTROLLER_QUEUE_NAME = 'agent-controller';

const notificationsModule = NotificationsModule.register({
  applicationId: 'agenstra',
  scopeMode: 'instance',
  controllerPath: 'admin/webhooks',
  queueName: AGENSTRA_CONTROLLER_QUEUE_NAME,
  eventCatalog: AGENSTRA_NOTIFICATION_EVENTS,
  resolveScopeKey: () => INSTANCE_SCOPE_KEY,
  assertAdmin: assertNotificationAdmin,
  email: {
    templateRoots: resolveIdentityEmailTemplateRoots(),
    emailEventCatalog: IDENTITY_EMAIL_EVENTS,
    subjectRegistry: IDENTITY_EMAIL_SUBJECTS,
    messages: new MessageCatalog(IDENTITY_EMAIL_MESSAGES),
    resolveCompanyName: () => resolveEmailCompanyName(),
    resolveCompanyFrom: () => resolveEmailCompanyFrom(),
  },
});
/**
 * In-app notifications (toasts + notification center): bus, relay and store in every process that publishes events.
 * The recipient resolver (rooms → users) enables the stored per-user history.
 */
const inAppNotificationsModule = InAppNotificationsModule.register({ applicationId: 'agenstra' });

@Module({
  imports: [notificationsModule, inAppNotificationsModule, AgenstraInAppNotificationRecipientsModule],
  providers: [AgenstraNotificationPublisher],
  exports: [AgenstraNotificationPublisher, notificationsModule, inAppNotificationsModule],
})
export class AgenstraNotificationsModule {}
