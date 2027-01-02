import { type HostIsolationCapabilitiesDto, ISOLATION_LEVELS, type IsolationLevel } from '@agenstra/containers-api';
import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import type { IsolationEventType } from '@agenstra/workspaces-api';
import { LiveService } from '@forepath/shared/backend/util-live';
import { Inject, Injectable } from '@nestjs/common';

import { WORKSPACES_LIVE } from '../constants/workspaces-live.constants';
import type { ClientIsolationSnapshotEntity } from '../entities/client-isolation-snapshot.entity';
import { ClientIsolationSnapshotsRepository } from '../repositories/client-isolation-snapshots.repository';
import { ClientsRepository } from '../repositories/clients.repository';
import { toIsolationEvent } from '../utils/workspaces-events.utils';

type EnhancedIsolationLevel = Exclude<IsolationLevel, 'standard'>;

interface IsolationTransition {
  readonly type: IsolationEventType;
  readonly level: IsolationLevel;
  readonly previousState: string | null;
}

const ENHANCED_LEVELS = ISOLATION_LEVELS.filter((level): level is EnhancedIsolationLevel => level !== 'standard');
const LEVEL_EVENTS: Readonly<
  Record<EnhancedIsolationLevel, { available: IsolationEventType; unavailable: IsolationEventType }>
> = {
  sandboxed: { available: 'isolation.sandbox_available', unavailable: 'isolation.sandbox_unavailable' },
  'sandboxed-kvm': { available: 'isolation.sandbox_kvm_available', unavailable: 'isolation.sandbox_kvm_unavailable' },
  microvm: { available: 'isolation.microvm_available', unavailable: 'isolation.microvm_unavailable' },
};

function listTransitions(
  previous: ClientIsolationSnapshotEntity | null,
  { levels }: HostIsolationCapabilitiesDto,
): IsolationTransition[] {
  const previousStates: Record<EnhancedIsolationLevel, string | null> = {
    sandboxed: previous?.sandboxedState ?? null,
    'sandboxed-kvm': previous?.sandboxedKvmState ?? null,
    microvm: previous?.microvmState ?? null,
  };
  const transitions = ENHANCED_LEVELS.flatMap((level): IsolationTransition[] => {
    const previousState = previousStates[level];
    const isReady = levels[level]?.state === 'ready';

    if (isReady === (previousState === 'ready')) return [];

    return [{ type: LEVEL_EVENTS[level][isReady ? 'available' : 'unavailable'], level, previousState }];
  });
  const previousState = previous?.standardState ?? null;

  if (levels.standard.state !== 'ready' && previousState !== levels.standard.state) {
    transitions.push({ type: 'isolation.baseline_failed', level: 'standard', previousState });
  }

  return transitions;
}

/** Remembers what the computers of the workspaces offer, and reports when it changes. */
@Injectable()
export class IsolationObservationsService {
  constructor(
    private readonly snapshots: ClientIsolationSnapshotsRepository,
    private readonly clients: ClientsRepository,
    @Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi<IsolationEventType>,
    private readonly live: LiveService,
  ) {}

  /** Only completed checks count, and each change is reported once. */
  async observe(clientId: string, capabilities: HostIsolationCapabilitiesDto): Promise<void> {
    if (!capabilities?.levels || !capabilities.probedAt || !capabilities.revision) return;

    const previous = await this.snapshots.findByClientId(clientId);

    if (previous?.revision === capabilities.revision) return;

    const isFirst = await this.snapshots.replace(clientId, previous, {
      revision: capabilities.revision,
      standardState: capabilities.levels.standard.state,
      sandboxedState: capabilities.levels.sandboxed.state,
      sandboxedKvmState: capabilities.levels['sandboxed-kvm']?.state ?? null,
      microvmState: capabilities.levels.microvm?.state ?? null,
      recommendedLevel: capabilities.recommendedLevel ?? null,
      capabilities,
      probedAt: new Date(capabilities.probedAt),
    });

    if (!isFirst) return;

    this.live.changed(WORKSPACES_LIVE, { id: clientId, action: 'updated' });
    await this.publishTransitions(clientId, listTransitions(previous, capabilities), capabilities);
  }

  private async publishTransitions(
    clientId: string,
    transitions: readonly IsolationTransition[],
    capabilities: HostIsolationCapabilitiesDto,
  ): Promise<void> {
    if (transitions.length === 0) return;

    const client = await this.clients.findById(clientId).catch(() => null);

    for (const { type, level, previousState } of transitions) {
      const { runtime, state, reasonCode = null } = capabilities.levels[level];

      this.events.publish(
        type,
        toIsolationEvent(clientId, {
          clientId,
          clientName: client?.name ?? null,
          level,
          runtime,
          previousState,
          state,
          reasonCode,
          recommendedLevel: capabilities.recommendedLevel ?? null,
          revision: capabilities.revision,
          probedAt: capabilities.probedAt ?? null,
        }),
      );
    }
  }
}
