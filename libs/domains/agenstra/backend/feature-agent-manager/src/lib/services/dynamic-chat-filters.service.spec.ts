import type { DynamicProviderLoaderService } from '@forepath/shared/backend/util-dynamic-provider-registry';

import { ChatFilterFactory } from '../providers/chat-filter.factory';

import { DynamicChatFiltersService } from './dynamic-chat-filters.service';

describe('DynamicChatFiltersService', () => {
  it('adds the filters of the packages in the variable, in place of existing ones', async () => {
    const filter = (direction: string) => ({ getType: () => 'acme', getDirection: () => direction });
    const factory = new ChatFilterFactory();
    const loadInstances = jest.fn().mockResolvedValue([filter('outgoing')]);

    factory.registerFilter(filter('incoming') as never);
    await new DynamicChatFiltersService(factory, {
      loadInstances,
    } as unknown as DynamicProviderLoaderService).onApplicationBootstrap();

    expect(loadInstances).toHaveBeenCalledWith('DYNAMIC_CHAT_FILTERS', 'optional', expect.anything());
    expect(factory.getFilter('acme').getDirection()).toBe('outgoing');
  });
});
