import {
  ATLASSIAN_CONNECTIONS,
  IMPORT_MARKERS,
  KNOWLEDGE_TREE,
  TICKETS,
} from '@forepath/agenstra/backend/util-contributor-host';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';

import { ClientsModule } from '../modules/clients.module';
import { ContextImportModule } from '../modules/context-import.module';
import { AtlassianSiteConnectionService } from '../services/atlassian-site-connection.service';
import { ExternalImportSyncMarkerService } from '../services/external-import-sync-marker.service';
import { KnowledgeTreeService } from '../services/knowledge-tree.service';
import { TicketsService } from '../services/tickets.service';

/** The compiler checks that the service offers everything that the host API promises. */
const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const PLATFORM = [
  offer(TICKETS, TicketsService),
  offer(KNOWLEDGE_TREE, KnowledgeTreeService),
  offer(IMPORT_MARKERS, ExternalImportSyncMarkerService),
  offer(ATLASSIAN_CONNECTIONS, AtlassianSiteConnectionService),
];

/** What the agent controller offers to contributors: tokens of `@forepath/agenstra/backend/util-contributor-host` only. */
@Global()
@Module({
  imports: [ClientsModule, ContextImportModule],
  providers: PLATFORM,
  exports: PLATFORM.map(({ provide }) => provide),
})
export class ContributorPlatformModule {}
