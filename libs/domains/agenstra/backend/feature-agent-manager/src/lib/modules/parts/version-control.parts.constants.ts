import { AgentsVcsController } from '../../controllers/agents-vcs.controller';
import { AgentsVerificationController } from '../../controllers/agents-verification.controller';
import { AgentGitCredentialsService } from '../../services/agent-git-credentials.service';
import { AgentGitStateBroadcastService } from '../../services/agent-git-state-broadcast.service';
import { AgentsVcsService } from '../../services/agents-vcs.service';
import { AgentsVerificationService } from '../../services/agents-verification.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `version-control` adds to the module. */
export const VERSION_CONTROL_PARTS: ModuleParts = {
  controllers: [AgentsVcsController, AgentsVerificationController],
  providers: [AgentGitStateBroadcastService, AgentsVcsService, AgentGitCredentialsService, AgentsVerificationService],
};
