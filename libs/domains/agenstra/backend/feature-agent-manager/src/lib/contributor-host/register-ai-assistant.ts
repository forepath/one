import {
  type AgentProvider,
  aiAssistant,
  ASSISTANTS,
  type AssistantsApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

function registerAiAssistant({ get }: ContributionHost, assistant: AgentProvider): void {
  get<AssistantsApi>(ASSISTANTS).registerProvider(assistant);
}

/** Environments can work with the assistant. */
export const acceptAiAssistants = accept(aiAssistant, registerAiAssistant);
