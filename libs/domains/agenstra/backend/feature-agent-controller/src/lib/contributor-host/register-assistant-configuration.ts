import { registerInstalledAssistant } from '@forepath/agenstra/backend/feature-agent-manager';
import {
  assistantConfiguration,
  type AssistantConfigurationProvider,
} from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { AssistantConfigurationsService } from '../services/assistant-configurations.service';

function registerAssistantConfiguration({ get }: ContributionHost, provider: AssistantConfigurationProvider): void {
  get(AssistantConfigurationsService).register(provider);
  registerInstalledAssistant(provider.getType());
}

/** Environments can be created with the assistant, and they get its configuration. */
export const acceptAssistantConfigurations = accept(assistantConfiguration, registerAssistantConfiguration);
