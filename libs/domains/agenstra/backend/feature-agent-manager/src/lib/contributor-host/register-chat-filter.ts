import { type ChatFilter, chatFilter } from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { ChatFilterFactory } from '../providers/chat-filter.factory';

function registerChatFilter({ get }: ContributionHost, filter: ChatFilter): void {
  get(ChatFilterFactory).registerFilter(filter);
}

/** Every chat message passes through the filter. */
export const acceptChatFilters = accept(chatFilter, registerChatFilter);
