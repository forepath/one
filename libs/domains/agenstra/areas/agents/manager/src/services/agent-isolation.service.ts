import type { AgentCreationRequest, StoredAgent } from '@agenstra/agents-api';
import {
  type AgentIsolationDto,
  buildIsolationSelection,
  containerRuntimeForIsolationLevel,
  effectiveIsolationLevel,
  GVISOR_ISOLATION_LEVEL_DESCRIPTION,
  HOST_ISOLATION,
  type HostIsolationApi,
  isEnhancedIsolationLevel,
  isGvisorIsolationLevel,
  isMicrovmIsolationLevel,
  ISOLATION_RUNTIME_FAILURE_CODE,
  type IsolationLevel,
  IsolationResolutionError,
  MICROVM_ISOLATION_LEVEL_DESCRIPTION,
  resolveIsolationRequest,
  STANDARD_ISOLATION_RUNTIME,
} from '@agenstra/containers-api';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { AGENTS_SETTINGS } from '../constants/agents.settings';
import type { CreationIsolation } from '../types/agent-creation.types';
import type { AgentsSettings } from '../types/agents-settings.types';
import { isolationRuntimesOf } from '../utils/isolation-runtimes.utils';

/** The isolation level of an environment: chosen once when it is created, never replaced by a weaker one. */
@Injectable()
export class AgentIsolationService {
  constructor(
    @Inject(HOST_ISOLATION) private readonly host: HostIsolationApi,
    @Inject(AGENTS_SETTINGS.token) private readonly settings: AgentsSettings,
  ) {}

  /** Throws when the level is not available or the selection was made for an earlier state of the host. */
  async resolveForCreation(request: AgentCreationRequest): Promise<CreationIsolation> {
    const capabilities = await this.host.getCapabilitiesForCreation();

    try {
      const resolution = resolveIsolationRequest(capabilities, request);

      return {
        level: resolution.level,
        runtime: containerRuntimeForIsolationLevel(resolution.level, isolationRuntimesOf(this.settings)),
        selection: buildIsolationSelection(resolution, capabilities.revision, request.isolationSelection),
      };
    } catch (error) {
      if (!(error instanceof IsolationResolutionError)) throw error;

      if (error.code === 'invalid-level') throw new BadRequestException(error.message);

      if (error.code === 'host-not-runnable') throw new ServiceUnavailableException(error.message);

      throw new ConflictException(error.message);
    }
  }

  recordSuccess(level: IsolationLevel): void {
    this.host.recordRuntimeSuccess(level);
  }

  recordFailure(level: IsolationLevel): void {
    this.host.recordRuntimeFailure(level);
  }

  /**
   * The answer (400) when the container does not run at this level. The agent controller finds it by its `code`. `null`
   * for the standard level, whose errors say enough themselves.
   */
  describeFailure(level: IsolationLevel, problem: string): BadRequestException | null {
    if (!isEnhancedIsolationLevel(level)) return null;

    const description =
      level === 'microvm' ? MICROVM_ISOLATION_LEVEL_DESCRIPTION : GVISOR_ISOLATION_LEVEL_DESCRIPTION[level];

    return new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: ISOLATION_RUNTIME_FAILURE_CODE,
      isolationLevel: level,
      message:
        `The ${description} container could not be started: ${problem}. ` +
        'The environment was not created; retry or explicitly choose the standard isolation level.',
    });
  }

  describe(agent: StoredAgent): AgentIsolationDto {
    const level = effectiveIsolationLevel(agent.isolationLevel);

    return { level, runtime: this.runtimeOf(agent, level), selection: agent.isolationSelection ?? null };
  }

  private runtimeOf(agent: StoredAgent, level: IsolationLevel): string {
    if (isGvisorIsolationLevel(level)) {
      const { runtime, sharedNetnsRuntime } = isolationRuntimesOf(this.settings)[level];

      // Behind a guard or in the network of the agent manager, the container uses the network of the kernel.
      return agent.egressGuardContainerId || this.settings.network ? sharedNetnsRuntime : runtime;
    }

    // The container around a virtual machine always runs on runc.
    return isMicrovmIsolationLevel(level)
      ? STANDARD_ISOLATION_RUNTIME
      : this.host.getCapabilities().levels.standard.runtime;
  }
}
