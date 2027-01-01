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
import { LiveModule } from '@forepath/shared/backend/util-live';
import { Module } from '@nestjs/common';

import { AgenstraInAppNotificationRecipientsModule } from '../notifications/agenstra-in-app-notification.recipients';
import { AGENSTRA_NOTIFICATION_EVENTS } from '../notifications/agenstra-notification.events';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { assertNotificationAdmin } from '../notifications/assert-notification-admin.util';

const notificationsModule = NotificationsModule.register({
  applicationId: 'agenstra',
  scopeMode: 'instance',
  controllerPath: 'admin/webhooks',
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

/** Live updates of the console. The whole installation is one scope, the read rules keep the workspaces apart. */
const liveModule = LiveModule.forRoot({
  applicationId: 'agenstra',
  scopeOfConnection: () => ({ scopeKey: INSTANCE_SCOPE_KEY }),
  currentScope: () => INSTANCE_SCOPE_KEY,
  runInScope: (_scopeKey, task) => task(),
});

@Module({
  imports: [notificationsModule, inAppNotificationsModule, liveModule, AgenstraInAppNotificationRecipientsModule],
  providers: [AgenstraNotificationPublisher],
  exports: [AgenstraNotificationPublisher, notificationsModule, inAppNotificationsModule],
})
export class AgenstraNotificationsModule {}
