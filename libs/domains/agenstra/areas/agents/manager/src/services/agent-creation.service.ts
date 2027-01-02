import {
  type AgentCreationRequest,
  CREATE_ENVIRONMENT_PROGRESS_STEPS,
  type CreateAgentResponseDto,
  DEFAULT_ASSISTANT_TYPE,
  type EnvironmentProgressRun,
  serializeAgentEnvironmentBaseline,
  type StoredAgent,
} from '@agenstra/agents-api';
import { CONTAINERS, type ContainersApi } from '@forepath/agenstra/backend/util-contributor-host';
import { PasswordService } from '@forepath/identity/backend';
import { BadRequestException, HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';

import { AGENTS_HOST_FOLDER, DEFAULT_WORKSPACE_FOLDER } from '../constants/agent-creation.constants';
import { AgentsRepository } from '../repositories/agents.repository';
import type { CreatedContainer, PlannedAgent } from '../types/agent-creation.types';
import { generatePassword } from '../utils/passwords.utils';

import { AgentAssistantsService } from './agent-assistants.service';
import { AgentDetailsService } from './agent-details.service';
import { AgentIsolationService } from './agent-isolation.service';
import { AgentLifecycleService } from './agent-lifecycle.service';
import { AssistantsService } from './assistants.service';
import { EnvironmentProgressService } from './environment-progress.service';
import { WorkerContainersService } from './worker-containers.service';

/** Creates an environment. When something fails, nothing of it is left. */
@Injectable()
export class AgentCreationService {
  private readonly logger = new Logger(AgentCreationService.name);

  constructor(
    private readonly agents: AgentsRepository,
    private readonly passwords: PasswordService,
    private readonly assistants: AssistantsService,
    private readonly agentAssistants: AgentAssistantsService,
    private readonly lifecycle: AgentLifecycleService,
    private readonly isolation: AgentIsolationService,
    private readonly workers: WorkerContainersService,
    @Inject(CONTAINERS) private readonly containers: ContainersApi,
    private readonly details: AgentDetailsService,
    private readonly progress: EnvironmentProgressService,
  ) {}

  /** The password is part of the answer, and never again of another one. */
  async create(request: AgentCreationRequest): Promise<CreateAgentResponseDto> {
    if (await this.agents.findByName(request.name)) {
      throw new BadRequestException(`Agent with name '${request.name}' already exists`);
    }

    const progress = this.progress.start({
      agentName: request.name,
      operation: 'create',
      steps: CREATE_ENVIRONMENT_PROGRESS_STEPS,
    });

    try {
      const isolation = await this.isolation.resolveForCreation(request);
      const password = generatePassword();
      const hashedPassword = await this.passwords.hashPassword(password);
      const planned = this.plan(request, isolation);
      const container = await this.workers.create(planned, progress);
      const response = await this.finish(planned, container, hashedPassword, progress);

      progress.complete();

      return { ...response, password };
    } catch (error) {
      progress.fail(error);

      throw error;
    }
  }

  /** Everything that can be wrong with the request, before anything is created. */
  private plan(request: AgentCreationRequest, isolation: PlannedAgent['isolation']): PlannedAgent {
    const volumePath = `${AGENTS_HOST_FOLDER}/${uuidv4()}`;
    // Known before any container exists, because their names contain it.
    const agent = { id: uuidv4(), request };
    const parts = this.lifecycle.planCreation(agent);
    const agentType = request.agentType || DEFAULT_ASSISTANT_TYPE;
    const provider = this.assistants.getProvider(agentType);

    return {
      agent,
      agentType,
      provider,
      workspacePath: provider.getBasePath?.() || DEFAULT_WORKSPACE_FOLDER,
      volumePath,
      assistantServerPassword: generatePassword(),
      isolation,
      parts,
    };
  }

  private async finish(
    planned: PlannedAgent,
    container: CreatedContainer,
    hashedPassword: string,
    progress: EnvironmentProgressRun,
  ): Promise<Omit<CreateAgentResponseDto, 'password'>> {
    const { containerId } = container;
    const { level } = planned.isolation;
    let stored: StoredAgent | undefined;
    let notReady = false;

    try {
      progress.advance('preparingRepository');
      await planned.parts.prepareWorkspace({
        containerId,
        agentType: planned.agentType,
        repositoryPath: planned.workspacePath + (planned.provider.getRepositoryPath?.() ?? ''),
      });
      progress.advance('persisting');
      stored = await this.agents.create(this.describeRecord(planned, container, hashedPassword));
      progress.setAgentId(stored.id);
      progress.advance('waitingForHealthy');

      try {
        await this.agentAssistants.waitForHealthy(stored.id, containerId, {
          password: planned.assistantServerPassword,
        });
      } catch (error) {
        notReady = true;

        throw error;
      }

      progress.advance('finalizing');
      this.isolation.recordSuccess(level);
      // The agent controller sends the configuration of the assistant afterwards.
      await this.lifecycle.created(stored, planned.workspacePath);

      return await this.details.describe(stored);
    } catch (error) {
      await this.cleanUp(container, stored?.id);

      if (error instanceof HttpException) throw error;

      const { message: text, stack } = error as Error;
      const message = text || 'Unknown agent creation error';

      this.logger.error(`Agent creation failed after container start: ${message}`, stack);

      // Only a container whose assistant never gets ready says something about the level, not for example Git.
      const failure = notReady ? this.isolation.describeFailure(level, message) : null;

      if (failure) this.isolation.recordFailure(level);

      // Shows the reason to the agent controller instead of an error without a text.
      throw failure ?? new BadRequestException(message);
    }
  }

  private describeRecord(
    { agent, agentType, volumePath, assistantServerPassword, isolation, parts }: PlannedAgent,
    { containerId, prepared }: CreatedContainer,
    hashedPassword: string,
  ): Partial<StoredAgent> {
    const { name, description, handoffProfile } = agent.request;

    return {
      id: agent.id,
      name,
      description,
      ...(handoffProfile?.trim() ? { handoffProfile: handoffProfile.trim() } : {}),
      hashedPassword,
      containerId,
      volumePath,
      agentType,
      assistantServerPassword,
      ...parts.record,
      environmentVariableBaseline: serializeAgentEnvironmentBaseline({}),
      isolationLevel: isolation.level,
      isolationSelection: isolation.selection,
      ...prepared.getRecord(),
    };
  }

  /** Its own errors only go to the log. The reason for the clean-up is more important. */
  private async cleanUp({ containerId, prepared }: CreatedContainer, storedId?: string): Promise<void> {
    await this.containers.deleteContainer(containerId).catch((error: Error) => {
      this.logger.error(
        `Failed to clean up container ${containerId} after agent creation failure: ${error.message}`,
        error.stack,
      );
    });
    await prepared.undo();

    if (!storedId) return;

    await this.agents.delete(storedId).catch((error: Error) => {
      this.logger.error(
        `Failed to remove agent ${storedId} after agent creation failure: ${error.message}`,
        error.stack,
      );
    });
  }
}
