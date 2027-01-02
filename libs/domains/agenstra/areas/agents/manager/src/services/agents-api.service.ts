import type { AgentsApi, StoredAgent } from '@agenstra/agents-api';
import { PasswordService } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';

import { AgentsRepository } from '../repositories/agents.repository';

/** The stored environments for other areas. Uses no hooks, so that hooks can use it. */
@Injectable()
export class AgentsApiService implements AgentsApi {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly passwords: PasswordService,
  ) {}

  async findById(id: string): Promise<StoredAgent | null> {
    return await this.agents.findById(id);
  }

  async getById(id: string): Promise<StoredAgent> {
    return await this.agents.getById(id);
  }

  async findByName(name: string): Promise<StoredAgent | null> {
    return await this.agents.findByName(name);
  }

  async listByIds(ids: string[]): Promise<StoredAgent[]> {
    return await this.agents.listByIds(ids);
  }

  async listWithContainers(): Promise<StoredAgent[]> {
    return await this.agents.listWithContainers();
  }

  async listWithEgressGuards(): Promise<StoredAgent[]> {
    return await this.agents.listWithEgressGuards();
  }

  async update(id: string, change: Partial<StoredAgent>): Promise<StoredAgent> {
    return await this.agents.update(id, change);
  }

  async verifyCredentials(id: string, password: string): Promise<boolean> {
    const agent = await this.agents.findById(id);

    return !!agent && (await this.passwords.verifyPassword(password, agent.hashedPassword));
  }

  async findAssistantSessionId(...session: Parameters<AgentsApi['findAssistantSessionId']>): Promise<string | null> {
    return await this.agents.findAssistantSessionId(...session);
  }

  async saveAssistantSession(...session: Parameters<AgentsApi['saveAssistantSession']>): Promise<void> {
    await this.agents.saveAssistantSession(...session);
  }

  async clearAssistantSession(...session: Parameters<AgentsApi['clearAssistantSession']>): Promise<void> {
    await this.agents.clearAssistantSession(...session);
  }
}
