import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { McpOAuthPendingFlowEntity } from '../entities/mcp-oauth-pending-flow.entity';
import type { McpOAuthFlowTarget, McpOAuthPendingFlow } from '../types/mcp-oauth.types';
import { firstReturnedFlow } from '../utils/mcp-oauth-rows.utils';

@Injectable()
export class McpOAuthPendingFlowsRepository {
  constructor(
    @InjectRepository(McpOAuthPendingFlowEntity)
    private readonly repository: Repository<McpOAuthPendingFlowEntity>,
  ) {}

  async deleteExpired(now: Date): Promise<void> {
    await this.repository.delete({ expiresAt: LessThan(now) });
  }

  /** Replaces an earlier flow for the same server. */
  async store(
    target: McpOAuthFlowTarget,
    flow: { stateHash: string; issuerOrigin: string; expiresAt: Date },
  ): Promise<void> {
    await this.repository.upsert(
      { clientId: target.clientId, agentId: target.agentId, serverName: target.serverName, ...flow },
      { conflictPaths: ['clientId', 'agentId', 'serverName'] },
    );
  }

  /** Deletes the flow and returns it, so that it can only be used once. `null` when none has this state. */
  async take(target: McpOAuthFlowTarget, stateHash: string): Promise<McpOAuthPendingFlow | null> {
    const result = await this.repository
      .createQueryBuilder()
      .delete()
      .from(McpOAuthPendingFlowEntity)
      .where(
        'client_id = :clientId AND agent_id = :agentId AND server_name = :serverName AND state_hash = :stateHash',
        { clientId: target.clientId, agentId: target.agentId, serverName: target.serverName, stateHash },
      )
      .returning(['issuerOrigin', 'expiresAt']) // entity property paths; raw rows carry the column names
      .execute();

    return firstReturnedFlow(result.raw);
  }
}
