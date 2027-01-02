import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

/**
 * Seam for publishing mapped agent events to future external bus consumers.
 * Assistants publish through this; default implementation is a no-op sink.
 */
export abstract class OutboundAgentEventPublisher {
  abstract publish(agentId: string, event: AgentResponseObject): void | Promise<void>;
}

@Injectable()
export class NoopOutboundAgentEventPublisher extends OutboundAgentEventPublisher {
  publish(_agentId: string, _event: AgentResponseObject): void {
    // Intentionally empty — external bus not wired yet.
  }
}
