import { type AgentProvider, aiAssistant } from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { AgentProviderFactory } from '../providers/agent-provider.factory';

function registerAiAssistant({ get }: ContributionHost, assistant: AgentProvider): void {
  get(AgentProviderFactory).registerProvider(assistant);
}

/** Environments can work with the assistant. */
export const acceptAiAssistants = accept(aiAssistant, registerAiAssistant);
