import {
  AGENT_ASSISTANTS,
  type AgentAssistantsApi,
  type AgentTerminalCallbacks,
  type AgentTerminalOptions,
  type AgentTerminals,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Injectable, Logger, NotFoundException, Inject } from '@nestjs/common';

/** Terminals in the containers. Remembers which assistant has opened a session, so that input needs no database. */
@Injectable()
export class AgentTerminalsService {
  private readonly logger = new Logger(AgentTerminalsService.name);
  private readonly owners = new Map<string, AgentTerminals>();

  constructor(@Inject(AGENT_ASSISTANTS) private readonly assistants: AgentAssistantsApi) {}

  async open(
    agentId: string,
    containerId: string,
    sessionId: string,
    options: AgentTerminalOptions,
    callbacks: AgentTerminalCallbacks,
  ): Promise<void> {
    const { terminals } = await this.assistants.getAssistant(agentId);

    if (!terminals) {
      throw new BadRequestException('The assistant of this environment has no terminals');
    }

    const owner = this.owners.get(sessionId);

    if (owner && owner !== terminals) {
      throw new BadRequestException(`Terminal session '${sessionId}' belongs to another environment`);
    }

    this.owners.set(sessionId, terminals);

    try {
      await terminals.open(agentId, containerId, sessionId, options, {
        onOutput: callbacks.onOutput,
        onClosed: () => {
          this.owners.delete(sessionId);
          callbacks.onClosed();
        },
      });
    } catch (error) {
      // A session of the same name that was already open stays with its owner.
      if (!owner) {
        this.owners.delete(sessionId);
      }

      throw error;
    }
  }

  async write(sessionId: string, data: string): Promise<void> {
    await this.getOwner(sessionId).write(sessionId, data);
  }

  async resize(sessionId: string, cols: number, rows: number): Promise<void> {
    await this.getOwner(sessionId).resize(sessionId, cols, rows);
  }

  async close(sessionId: string): Promise<void> {
    const owner = this.getOwner(sessionId);

    this.owners.delete(sessionId);
    await owner.close(sessionId);
  }

  async closeAll(sessionIds: Iterable<string>): Promise<void> {
    for (const sessionId of sessionIds) {
      try {
        await this.close(sessionId);
      } catch (error) {
        const err = error as { message?: string };

        if (!err.message?.includes('not found')) {
          this.logger.warn(`Failed to close PTY session ${sessionId}: ${err.message}`);
        }
      }
    }
  }

  private getOwner(sessionId: string): AgentTerminals {
    const owner = this.owners.get(sessionId);

    if (!owner) {
      throw new NotFoundException(`Terminal session '${sessionId}' not found`);
    }

    return owner;
  }
}
