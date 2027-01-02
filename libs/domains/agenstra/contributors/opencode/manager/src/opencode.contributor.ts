import { aiAssistant, defineAgenstraContributor } from '@forepath/agenstra/backend/util-contributor-host';

import { OpenCodeConfigClient } from './clients/opencode-config.client';
import { OpenCodeServerClient } from './clients/opencode-server.client';
import { OPENCODE_KEY, OPENCODE_NAME } from './constants/opencode.constants';
import { OPENCODE_SETTINGS } from './constants/opencode.settings';
import { OpenCodeAssistant } from './contributions/opencode.assistant';
import { AgentsOpencodeConfigController } from './controllers/agents-opencode-config.controller';
import { AgentsOpencodeMcpController } from './controllers/agents-opencode-mcp.controller';
import { OpenCodeCatalogService } from './services/opencode-catalog.service';
import { OpenCodeConfigSyncService } from './services/opencode-config-sync.service';
import { OpenCodeConfigurationService } from './services/opencode-configuration.service';
import { OpenCodeEventMapperService } from './services/opencode-event-mapper.service';
import { OpenCodeEventsService } from './services/opencode-events.service';
import { OpenCodeInteractionsService } from './services/opencode-interactions.service';
import { OpenCodeMcpService } from './services/opencode-mcp.service';
import { OpenCodeOperationsService } from './services/opencode-operations.service';
import { OpenCodePromptRootsService } from './services/opencode-prompt-roots.service';
import { OpenCodeRuntimeService } from './services/opencode-runtime.service';
import { OpenCodeServerService } from './services/opencode-server.service';
import { OpenCodeSessionsService } from './services/opencode-sessions.service';
import { OpenCodeSkillsService } from './services/opencode-skills.service';
import { OpenCodeTerminalsService } from './services/opencode-terminals.service';
import { OpenCodeTurnStatusService } from './services/opencode-turn-status.service';

export default defineAgenstraContributor({
  key: OPENCODE_KEY,
  family: 'provider',
  displayName: OPENCODE_NAME,
  apiVersion: 1,
  settings: OPENCODE_SETTINGS,
  controllers: [AgentsOpencodeConfigController, AgentsOpencodeMcpController],
  providers: [
    OpenCodeServerClient,
    OpenCodeConfigClient,
    OpenCodeServerService,
    OpenCodeSessionsService,
    OpenCodeEventsService,
    OpenCodeEventMapperService,
    OpenCodeInteractionsService,
    OpenCodePromptRootsService,
    OpenCodeTurnStatusService,
    OpenCodeRuntimeService,
    OpenCodeTerminalsService,
    OpenCodeOperationsService,
    OpenCodeConfigurationService,
    OpenCodeSkillsService,
    OpenCodeCatalogService,
    OpenCodeMcpService,
    OpenCodeConfigSyncService,
  ],
  contributes: [aiAssistant(OpenCodeAssistant)],
});
