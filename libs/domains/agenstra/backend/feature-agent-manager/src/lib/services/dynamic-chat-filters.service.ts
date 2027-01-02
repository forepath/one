import type { ChatFilter } from '@forepath/agenstra/backend/util-contributor-host';
import {
  DynamicProviderLoaderService,
  registerDynamicProviders,
} from '@forepath/shared/backend/util-dynamic-provider-registry';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';

import { ChatFilterFactory } from '../providers/chat-filter.factory';

/** Filters from `DYNAMIC_CHAT_FILTERS`. They come after those of the contributors and may replace them. */
@Injectable()
export class DynamicChatFiltersService implements OnApplicationBootstrap {
  constructor(
    private readonly chatFilters: ChatFilterFactory,
    private readonly dynamicLoader: DynamicProviderLoaderService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await registerDynamicProviders<ChatFilter>({
      envKey: 'DYNAMIC_CHAT_FILTERS',
      criticality: 'optional',
      register: (filter) => this.chatFilters.registerFilter(filter),
      dynamicLoader: this.dynamicLoader,
      loggerContext: 'ChatFilterFactory',
    });
  }
}
