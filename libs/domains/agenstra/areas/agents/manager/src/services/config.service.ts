import type { AgentTypeInfo, GitRepositorySetupMode } from '@agenstra/agents-api';
import { Inject, Injectable } from '@nestjs/common';

import { AGENTS_SETTINGS } from '../constants/agents.settings';
import type { AgentsSettings } from '../types/agents-settings.types';
import { describeCapabilities } from '../utils/capabilities.utils';

import { AssistantsService } from './assistants.service';

/** What people can choose from when they create an environment. */
@Injectable()
export class ConfigService {
  constructor(
    @Inject(AGENTS_SETTINGS.token) private readonly settings: AgentsSettings,
    private readonly assistants: AssistantsService,
  ) {}

  getGitRepositoryUrl(): string | undefined {
    return this.settings.gitRepositoryUrl;
  }

  getGitRepositorySetupMode(): GitRepositorySetupMode {
    return this.settings.gitRepositorySetupMode;
  }

  getAvailableAgentTypes(): AgentTypeInfo[] {
    return this.assistants.getRegisteredTypes().map((type) => {
      const provider = this.assistants.getProvider(type);

      return {
        type: provider.getType(),
        displayName: provider.getDisplayName(),
        capabilities: describeCapabilities(provider),
      };
    });
  }
}
