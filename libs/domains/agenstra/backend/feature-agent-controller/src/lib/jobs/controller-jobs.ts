import {
  type AnyJobDefinition,
  emailDeliverJob,
  queueHistoryCleanupJob,
  updateCheckJob,
  webhookDeliverJob,
  webhookDeliveryRetentionJob,
} from '@forepath/shared/backend';

import { agentHandoffJob } from './agent-handoff.job';
import { agentTaskJob } from './agent-task.job';
import { autonomousTicketJob } from './autonomous-ticket.job';
import { contextImportJob } from './context-import.job';
import { deploymentHistorySyncJob } from './deployment-history-sync.job';
import { deploymentRunPollJob } from './deployment-run-poll.job';
import { egressEventsIngestJob } from './egress-events-ingest.job';
import { isolationCapabilitiesJob } from './isolation-capabilities.job';
import { knowledgeEmbeddingJob } from './knowledge-embedding.job';
import { opencodeConfigSyncJob } from './opencode-config-sync.job';
import { opencodeLayerFilesSyncJob } from './opencode-layer-files-sync.job';
import { opencodeMcpServersRefreshJob } from './opencode-mcp-servers-refresh.job';
import { opencodeProvidersRefreshJob } from './opencode-providers-refresh.job';
import { searchIndexSyncJob } from './search-index-sync.job';
import { searchReindexJob } from './search-reindex.job';
import { workspaceGraphSnapshotJob } from './workspace-graph-snapshot.job';

/** Every background job of the agent controller. Each one is described in its own file. */
export const CONTROLLER_JOBS: readonly AnyJobDefinition[] = [
  emailDeliverJob,
  webhookDeliverJob,
  webhookDeliveryRetentionJob,
  updateCheckJob,
  queueHistoryCleanupJob('maintenance'),
  agentHandoffJob,
  agentTaskJob,
  autonomousTicketJob,
  contextImportJob,
  deploymentHistorySyncJob,
  deploymentRunPollJob,
  egressEventsIngestJob,
  isolationCapabilitiesJob,
  knowledgeEmbeddingJob,
  opencodeConfigSyncJob,
  opencodeLayerFilesSyncJob,
  opencodeMcpServersRefreshJob,
  opencodeProvidersRefreshJob,
  searchIndexSyncJob,
  searchReindexJob,
  workspaceGraphSnapshotJob,
];
