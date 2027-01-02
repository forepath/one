import {
  type HostIsolationCapabilitiesDto,
  isEnhancedIsolationLevel,
  ISOLATION_RUNTIME_FAILURE_CODE,
  type IsolationResolution,
  IsolationResolutionError,
  resolveIsolationRequest,
  runtimeForIsolationLevel,
} from '@agenstra/containers-api';
import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import type {
  CreatedEnvironment,
  CreationIsolationEventType,
  CreationIsolationPlan,
  IsolationRequest,
  WorkspaceIsolationApi,
} from '@agenstra/workspaces-api';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { redactErrorMessage } from '../utils/error-messages.utils';
import { normalizeIsolationCapabilities } from '../utils/isolation-capabilities.utils';
import { toIsolationOverrideEvent, toSandboxCreationFailedEvent } from '../utils/workspaces-events.utils';

import { IsolationSummariesService } from './isolation-summaries.service';
import { WorkspaceHostService } from './workspace-host.service';

/** Older agent managers report a container that did not start only with this message. */
const RUNTIME_FAILURE_PATTERN =
  /(?:sandboxed(?:-kvm)? \(gVisor(?: on KVM)?\)|microvm \(KVM microVM\)) container could not be started/i;

function resolveRequest(capabilities: HostIsolationCapabilitiesDto, request: IsolationRequest): IsolationResolution {
  try {
    return resolveIsolationRequest(capabilities, request);
  } catch (error) {
    if (!(error instanceof IsolationResolutionError)) throw error;

    if (error.code === 'invalid-level') throw new BadRequestException(error.message);

    if (error.code === 'host-not-runnable') throw new ServiceUnavailableException(error.message);

    throw new ConflictException(error.message);
  }
}

function isRuntimeFailure(error: unknown, message: string): boolean {
  const body = error instanceof HttpException ? error.getResponse() : undefined;
  const code = body && typeof body === 'object' ? (body as { code?: unknown }).code : undefined;

  return code === ISOLATION_RUNTIME_FAILURE_CODE || RUNTIME_FAILURE_PATTERN.test(message);
}

/** Isolation of new environments. The agent manager checks the choice again. */
@Injectable()
export class IsolationPlansService implements WorkspaceIsolationApi {
  constructor(
    private readonly host: WorkspaceHostService,
    private readonly summaries: IsolationSummariesService,
    @Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi<CreationIsolationEventType>,
  ) {}

  async planCreation(clientId: string, request: IsolationRequest, userId?: string): Promise<CreationIsolationPlan> {
    const capabilities = await this.getReadyCapabilities(clientId);
    const isolationSelection = userId ? { selectedBy: userId } : {};
    const chosen = request.isolationLevel ? { isolationLevel: request.isolationLevel } : {};

    if (capabilities) {
      return {
        // With the revision, the agent manager refuses the plan if something has changed in between
        forward: { ...chosen, capabilityRevision: capabilities.revision, isolationSelection },
        resolution: resolveRequest(capabilities, request),
        capabilities,
      };
    }

    if (request.isolationLevel && request.isolationLevel !== 'standard') {
      throw new ConflictException(
        request.isolationLevel === 'sandboxed'
          ? 'Sandboxed isolation is not available on this workspace'
          : `Isolation level '${request.isolationLevel}' is not available on this workspace`,
      );
    }

    // The choice is still passed on: if the agent manager knows levels after all, it must not take its own default
    const revision = request.capabilityRevision ? { capabilityRevision: request.capabilityRevision } : {};

    return { forward: { ...chosen, ...revision, isolationSelection }, resolution: null, capabilities: null };
  }

  notifyCreated(
    clientId: string,
    { resolution, capabilities }: CreationIsolationPlan,
    created: CreatedEnvironment,
  ): void {
    if (resolution?.selectionSource !== 'user-override') return;

    this.events.publish(
      'agent.isolation_overridden',
      toIsolationOverrideEvent(clientId, {
        agentId: created.id,
        agentName: created.name ?? null,
        automaticSelection: resolution.automaticSelection,
        effectiveSelection: created.isolation?.level ?? resolution.level,
        selectedBy: created.isolation?.selection?.selectedBy ?? null,
        capabilityRevision: capabilities?.revision ?? null,
      }),
    );
  }

  /** Only for containers that did not start, not for example for a name that is taken. */
  notifyCreationFailed(
    clientId: string,
    { resolution, capabilities }: CreationIsolationPlan,
    agentName: string,
    error: unknown,
  ): void {
    const message = (error as { message?: string })?.message ?? '';
    const level = resolution?.level;

    if (!level || !isEnhancedIsolationLevel(level) || !isRuntimeFailure(error, message)) return;

    this.events.publish(
      'agent.sandbox_creation_failed',
      toSandboxCreationFailedEvent(clientId, {
        agentName,
        isolationLevel: level,
        runtime: capabilities?.levels[level]?.runtime ?? runtimeForIsolationLevel(level),
        error: redactErrorMessage(message || 'Unknown error'),
        occurredAt: new Date().toISOString(),
      }),
    );

    // The level may be broken for everybody
    this.summaries.refresh(clientId).catch(() => undefined);
  }

  /** Checks again when the first check is not finished or standard Docker failed, which is often only for a moment. */
  private async getReadyCapabilities(clientId: string): Promise<HostIsolationCapabilitiesDto | null> {
    const capabilities = await this.summaries.findCapabilities(clientId);

    if (!capabilities || (capabilities.probedAt && capabilities.levels.standard.state === 'ready')) return capabilities;

    try {
      const probed = await this.host.probeIsolation(clientId);

      return probed?.levels ? normalizeIsolationCapabilities(probed) : capabilities;
    } catch {
      return capabilities;
    }
  }
}
