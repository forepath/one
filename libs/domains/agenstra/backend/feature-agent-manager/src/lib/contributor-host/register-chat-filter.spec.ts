import {
  type ChatFilter,
  chatFilter,
  defineAgenstraContributor,
} from '@forepath/agenstra/backend/util-contributor-host';

import { ChatFilterFactory } from '../providers/chat-filter.factory';

import { checkManagerRegistrations } from './agenstra-manager-application';
import { acceptChatFilters } from './register-chat-filter';

const filter = { getType: () => 'acme', getDirection: () => 'incoming', filter: jest.fn() } as unknown as ChatFilter;
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [chatFilter(filter)],
});

describe('chat filters of contributors', () => {
  it('can be used', () => {
    const factory = new ChatFilterFactory();

    acceptChatFilters.register({ registration, get: () => factory as never }, filter);

    expect(factory.getFilter('acme')).toBe(filter);
  });

  it('are accepted by the agent manager', () => {
    expect(checkManagerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
