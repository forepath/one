import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import { ClientEntity, OidcClientCredentialsService } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { UpdatesModule } from '@forepath/shared/backend';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { assertUpdatesAdmin } from '../notifications/assert-updates-admin.util';
import { ClientsRepository } from '../repositories/clients.repository';
import { AgentManagerInstanceScrapeService } from '../services/agent-manager-instance-scrape.service';

let eventsRef: AgenstraEventsApi | null = null;
let instanceScrapeRef: AgentManagerInstanceScrapeService | null = null;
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
  imports: [TypeOrmModule.forFeature([ClientEntity]), updatesModule],
  providers: [
    ClientsRepository,
    OidcClientCredentialsService,
    AgentManagerInstanceScrapeService,
    {
      provide: 'UPDATES_NOTIFICATION_WIRE',
      useFactory: (events: AgenstraEventsApi, scrapeService: AgentManagerInstanceScrapeService) => {
        eventsRef = events;
        instanceScrapeRef = scrapeService;

        return true;
      },
      inject: [AGENSTRA_EVENTS, AgentManagerInstanceScrapeService],
    },
  ],
  exports: [updatesModule, AgentManagerInstanceScrapeService],
})
export class AgenstraUpdatesModule {}
