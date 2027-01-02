import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import { AGENT_MANAGER_STATES, type AgentManagerStatesApi } from '@agenstra/workspaces-api';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { UpdatesModule } from '@forepath/shared/backend';
import { Module } from '@nestjs/common';

import { assertUpdatesAdmin } from '../notifications/assert-updates-admin.util';

let eventsRef: AgenstraEventsApi | null = null;
let instanceScrapeRef: AgentManagerStatesApi | null = null;
const updatesModule = UpdatesModule.register({
  applicationId: 'agenstra',
  productScope: 'agenstra',
  serviceName: 'agent-controller',
  controllerPath: 'admin/updates',
  resolveScopeKey: () => INSTANCE_SCOPE_KEY,
  assertAdmin: assertUpdatesAdmin,
  publishNotification: (type, data) => {
    eventsRef?.publish(type, { data });
  },
  refreshRemoteInstances: async () => {
    await instanceScrapeRef?.refreshRemoteInstances();
  },
});

@Module({
  imports: [updatesModule],
  providers: [
    {
      provide: 'UPDATES_NOTIFICATION_WIRE',
      useFactory: (events: AgenstraEventsApi, scrapeService: AgentManagerStatesApi) => {
        eventsRef = events;
        instanceScrapeRef = scrapeService;

        return true;
      },
      inject: [AGENSTRA_EVENTS, AGENT_MANAGER_STATES],
    },
  ],
  exports: [updatesModule],
})
export class AgenstraUpdatesModule {}
