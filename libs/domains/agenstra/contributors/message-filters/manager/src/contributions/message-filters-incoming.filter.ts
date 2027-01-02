import {
  type ChatFilter,
  type FilterContext,
  FilterDirection,
  type FilterResult,
  MESSAGE_FILTER_RULES,
  type MessageFilterRulesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

/** Layered message filter rules (agent configuration → Security → Message filters) for user messages. */
@Injectable()
export class MessageFiltersIncomingFilter implements ChatFilter {
  constructor(@Inject(MESSAGE_FILTER_RULES) private readonly rules: MessageFilterRulesApi) {}

  getType(): string {
    return 'message-filters-incoming';
  }

  getDisplayName(): string {
    return 'Message filters (incoming)';
  }

  getDirection(): FilterDirection {
    return FilterDirection.INCOMING;
  }

  async filter(message: string, context?: FilterContext): Promise<FilterResult> {
    return await this.rules.evaluate(context?.agentId, message, 'incoming');
  }
}
