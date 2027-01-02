import type { AgentTypeCapabilities } from '@agenstra/agents-api';
import type { AgentProvider } from '@forepath/agenstra/backend/util-contributor-host';

/** What API clients learn about an assistant. Contributors may have more in the same object. */
export function describeCapabilities(provider: AgentProvider): AgentTypeCapabilities {
  const { transport, supportsChat, supportsStreaming, supportsToolEvents, supportsQuestions } =
    provider.getCapabilities();

  return { transport, supportsChat, supportsStreaming, supportsToolEvents, supportsQuestions };
}
