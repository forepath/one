import {
  type ChatFilter,
  type FilterContext,
  FilterDirection,
  type FilterResult,
  MESSAGE_FILTER_RULES,
  type MessageFilterRulesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

/** Layered message filter rules (agent configuration → Security → Message filters) for agent responses. */
@Injectable()
export class MessageFiltersOutgoingFilter implements ChatFilter {
  constructor(@Inject(MESSAGE_FILTER_RULES) private readonly rules: MessageFilterRulesApi) {}

  getType(): string {
    return 'message-filters-outgoing';
  }

  getDisplayName(): string {
    return 'Message filters (outgoing)';
  }

  getDirection(): FilterDirection {
    return FilterDirection.OUTGOING;
  }

  async filter(message: string, context?: FilterContext): Promise<FilterResult> {
    return await this.rules.evaluate(context?.agentId, message, 'outgoing');
  }
}
