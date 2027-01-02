import {
  assistantConfiguration,
  browserPage,
  defineAgenstraContributor,
  searchRecords,
} from '@forepath/agenstra/backend/util-contributor-host';

import { MCP_OAUTH_CALLBACK_PAGE } from './constants/mcp-oauth.constants';
import { OPENCODE_KEY, OPENCODE_NAME } from './constants/opencode.constants';
import { OPENCODE_SETTINGS } from './constants/opencode.settings';
import { OpencodeMcpServersSearch } from './contributions/opencode-mcp-servers.search';
import { OpencodeProvidersSearch } from './contributions/opencode-providers.search';
import { OpencodeAssistant } from './contributions/opencode.assistant';
import { AdminOpencodeConfigController } from './controllers/admin-opencode-config.controller';
import { AdminOpencodeLayerFilesController } from './controllers/admin-opencode-layer-files.controller';
import { ClientOpencodeConfigController } from './controllers/client-opencode-config.controller';
import { ClientOpencodeLayerFilesController } from './controllers/client-opencode-layer-files.controller';
import { ClientOpencodeMcpController } from './controllers/client-opencode-mcp.controller';
import { McpOAuthCallbackController } from './controllers/mcp-oauth-callback.controller';
import { OpencodeMcpServersController } from './controllers/opencode-mcp-servers.controller';
import { OpencodeProvidersController } from './controllers/opencode-providers.controller';
import { ClientOpencodeConfigEntity } from './entities/client-opencode-config.entity';
import { GlobalOpencodeConfigEntity } from './entities/global-opencode-config.entity';
import { McpOAuthPendingFlowEntity } from './entities/mcp-oauth-pending-flow.entity';
import { OpencodeConfigSyncTargetEntity } from './entities/opencode-config-sync-target.entity';
import { OpencodeLayerFileSyncTargetEntity } from './entities/opencode-layer-file-sync-target.entity';
import { OpencodeLayerFileEntity } from './entities/opencode-layer-file.entity';
import { OpencodeMcpServerEntity } from './entities/opencode-mcp-server.entity';
import { OpencodeProviderEntity } from './entities/opencode-provider.entity';
import { opencodeConfigSyncJob } from './jobs/opencode-config-sync.job';
import { opencodeLayerFilesSyncJob } from './jobs/opencode-layer-files-sync.job';
import { opencodeMcpServersRefreshJob } from './jobs/opencode-mcp-servers-refresh.job';
import { opencodeProvidersRefreshJob } from './jobs/opencode-providers-refresh.job';
import { ClientOpencodeConfigRepository } from './repositories/client-opencode-config.repository';
import { GlobalOpencodeConfigRepository } from './repositories/global-opencode-config.repository';
import { McpOAuthPendingFlowsRepository } from './repositories/mcp-oauth-pending-flows.repository';
import { OpencodeConfigSyncTargetsRepository } from './repositories/opencode-config-sync-targets.repository';
import { OpencodeLayerFileSyncTargetsRepository } from './repositories/opencode-layer-file-sync-targets.repository';
import { OpencodeLayerFilesRepository } from './repositories/opencode-layer-files.repository';
import { OpencodeMcpServersRepository } from './repositories/opencode-mcp-servers.repository';
import { OpencodeProvidersRepository } from './repositories/opencode-providers.repository';
import { McpOAuthPendingFlowService } from './services/mcp-oauth-pending-flow.service';
import { McpSignInService } from './services/mcp-sign-in.service';
import { OpencodeConfigEditorService } from './services/opencode-config-editor.service';
import { OpencodeConfigSyncTargetsService } from './services/opencode-config-sync-targets.service';
import { OpencodeConfigService } from './services/opencode-config.service';
import { OpencodeEffectiveConfigSyncService } from './services/opencode-effective-config-sync.service';
import { OpencodeLayerFileStorageService } from './services/opencode-layer-file-storage.service';
import { OpencodeLayerFilesResetService } from './services/opencode-layer-files-reset.service';
import { OpencodeLayerFilesSyncService } from './services/opencode-layer-files-sync.service';
import { OpencodeLayerFilesService } from './services/opencode-layer-files.service';
import { OpencodeManagerClientService } from './services/opencode-manager-client.service';
import { OpencodeMcpServersBootstrapService } from './services/opencode-mcp-servers-bootstrap.service';
import { OpencodeMcpServersCatalogService } from './services/opencode-mcp-servers-catalog.service';
import { OpencodeProvidersBootstrapService } from './services/opencode-providers-bootstrap.service';
import { OpencodeProvidersCatalogService } from './services/opencode-providers-catalog.service';

export default defineAgenstraContributor({
  key: OPENCODE_KEY,
  family: 'provider',
  displayName: OPENCODE_NAME,
  apiVersion: 1,
  settings: OPENCODE_SETTINGS,
  entities: [
    ClientOpencodeConfigEntity,
    GlobalOpencodeConfigEntity,
    McpOAuthPendingFlowEntity,
    OpencodeConfigSyncTargetEntity,
    OpencodeLayerFileSyncTargetEntity,
    OpencodeLayerFileEntity,
    OpencodeMcpServerEntity,
    OpencodeProviderEntity,
  ],
  queueJobs: [
    opencodeConfigSyncJob,
    opencodeLayerFilesSyncJob,
    opencodeMcpServersRefreshJob,
    opencodeProvidersRefreshJob,
  ],
  controllers: [
    AdminOpencodeConfigController,
    AdminOpencodeLayerFilesController,
    ClientOpencodeConfigController,
    ClientOpencodeLayerFilesController,
    ClientOpencodeMcpController,
    McpOAuthCallbackController,
    OpencodeMcpServersController,
    OpencodeProvidersController,
  ],
  providers: [
    ClientOpencodeConfigRepository,
    GlobalOpencodeConfigRepository,
    McpOAuthPendingFlowsRepository,
    OpencodeConfigSyncTargetsRepository,
    OpencodeLayerFileSyncTargetsRepository,
    OpencodeLayerFilesRepository,
    OpencodeMcpServersRepository,
    OpencodeProvidersRepository,
    McpOAuthPendingFlowService,
    McpSignInService,
    OpencodeConfigEditorService,
    OpencodeConfigSyncTargetsService,
    OpencodeConfigService,
    OpencodeEffectiveConfigSyncService,
    OpencodeLayerFileStorageService,
    OpencodeLayerFilesResetService,
    OpencodeLayerFilesSyncService,
    OpencodeLayerFilesService,
    OpencodeManagerClientService,
    OpencodeMcpServersBootstrapService,
    OpencodeMcpServersCatalogService,
    OpencodeProvidersBootstrapService,
    OpencodeProvidersCatalogService,
  ],
  contributes: [
    assistantConfiguration(OpencodeAssistant),
    searchRecords(OpencodeProvidersSearch),
    searchRecords(OpencodeMcpServersSearch),
    browserPage({ path: MCP_OAUTH_CALLBACK_PAGE }),
  ],
});
