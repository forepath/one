import type { AgentResponseDto, AgentUpdateRequest, StoredAgent } from '@agenstra/agents-api';
import { BadRequestException, Injectable } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';

import { AgentDetailsService } from './agent-details.service';

/** What people can change about an environment. */
@Injectable()
export class AgentChangesService {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly details: AgentDetailsService,
  ) {}

  /** What is missing stays as it is. An empty profile removes it. */
  async update(
    id: string,
    { name, description, handoffProfile, agentType }: AgentUpdateRequest,
  ): Promise<AgentResponseDto> {
    if (name) {
      const other = await this.agents.findByName(name);

      if (other && other.id !== id) throw new BadRequestException(`Agent with name '${name}' already exists`);
    }

    const change: Partial<StoredAgent> = {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(handoffProfile !== undefined && { handoffProfile: handoffProfile.trim() || null }),
      ...(agentType !== undefined && { agentType }),
    };

    return await this.details.describe(await this.agents.update(id, change));
  }
}
