import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { LiveModule } from '@forepath/shared/backend/util-live';
import { Module } from '@nestjs/common';

import { AgenstraInAppNotificationRecipientsModule } from '../notifications/agenstra-in-app-notification.recipients';
import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';

/** Live updates of the console. The whole installation is one scope, the read rules keep the workspaces apart. */
const liveModule = LiveModule.forRoot({
  applicationId: 'agenstra',
  scopeOfConnection: () => ({ scopeKey: INSTANCE_SCOPE_KEY }),
  currentScope: () => INSTANCE_SCOPE_KEY,
  runInScope: (_scopeKey, task) => task(),
});

/** The events of the agent controller. The area `notification-delivery` sends them. */
@Module({
  imports: [liveModule, AgenstraInAppNotificationRecipientsModule],
  providers: [AgenstraNotificationPublisher],
  exports: [AgenstraNotificationPublisher],
})
export class AgenstraNotificationsModule {}
