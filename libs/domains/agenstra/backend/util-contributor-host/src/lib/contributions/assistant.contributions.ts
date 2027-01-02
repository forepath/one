import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';

import type { AgentProvider } from '../assistants/agent-provider.interface';
import type { ChatFilter } from '../chat-filters/chat-filter.interface';
import { FilterDirection } from '../chat-filters/constants/filter-direction.constants';

/**
 * Works in the environments of the agent manager: `contributes: [aiAssistant(AcmeAssistant)]`. Its type has to be the key
 * of the contributor. Environments store it, so it never changes.
 */
export const aiAssistant: ContributionType<AgentProvider> = defineContributionType<AgentProvider>({
  id: 'agenstra.ai-assistant',
  validate: (assistant, { key }) => {
    if (assistant.getType?.() !== key) return `its type "${assistant.getType?.()}" is not "${key}"`;

    if (!assistant.getDisplayName?.()) return 'the assistant has no name';

    if (typeof assistant.getDockerImage !== 'function') return 'the assistant names no image for its containers';

    return typeof assistant.sendMessage === 'function' ? null : 'the assistant cannot receive messages';
  },
});

/**
 * Checks the messages of chats before they reach the assistant or the user. Its type is the key of the contributor, or
 * starts with it when there are several: `acme-incoming`.
 */
export const chatFilter: ContributionType<ChatFilter> = defineContributionType<ChatFilter>({
  id: 'agenstra.chat-filter',
  validate: (filter, { key }) => {
    const type = filter.getType?.();

    if (type !== key && !type?.startsWith(`${key}-`)) return `its type "${type}" does not start with "${key}"`;

    if (!Object.values(FilterDirection).includes(filter.getDirection?.())) return 'the filter has no direction';

    return typeof filter.filter === 'function' ? null : 'it cannot filter messages';
  },
});
