import type { HostIsolationCapabilitiesDto } from '@agenstra/containers-api';

import type { ClientIsolationSnapshotEntity } from '../entities/client-isolation-snapshot.entity';
import { ClientIsolationSnapshotsRepository } from '../repositories/client-isolation-snapshots.repository';
import { IsolationObservationsService } from '../services/isolation-observations.service';
import { IsolationPlansService } from '../services/isolation-plans.service';
import { IsolationSummariesService } from '../services/isolation-summaries.service';

const PROBED_AT = '2026-10-15T20:00:00.000Z';
const QUERY_METHODS = ['update', 'set', 'where', 'insert', 'into', 'values', 'orIgnore', 'orUpdate', 'returning'];

export function capabilities(
  standard = 'ready',
  sandboxed = 'ready',
  revision = 'sha256:current',
  probedAt: string | null = PROBED_AT,
  sandboxedKvm = 'unsupported',
  microvm = 'unsupported',
): HostIsolationCapabilitiesDto {
  const levels = {
    standard: { rank: 1, runtime: 'runc', state: standard as 'ready' },
    sandboxed: { rank: 2, runtime: 'runsc-systrap', state: sandboxed as 'ready' },
    'sandboxed-kvm': { rank: 3, runtime: 'runsc-kvm', state: sandboxedKvm as 'ready' },
    microvm: { rank: 4, runtime: 'runc', state: microvm as 'ready' },
  };
  const available = (['microvm', 'sandboxed-kvm', 'sandboxed', 'standard'] as const).filter(
    (level) => levels[level].state === 'ready',
  );

  return {
    revision,
    probedAt: probedAt as string,
    probing: false,
    levels,
    recommendedLevel: standard === 'ready' ? (available[0] ?? null) : null,
    availableLevels: standard === 'ready' ? [...available] : [],
  };
}

/** From an agent manager that knows neither gVisor with KVM nor virtual machines. */
export function preKvmCapabilities(revision = 'sha256:current'): HostIsolationCapabilitiesDto {
  const current = capabilities('ready', 'ready', revision);
  const { 'sandboxed-kvm': _omitted, microvm: _omittedMicrovm, ...levels } = current.levels;

  return { ...current, levels: levels as HostIsolationCapabilitiesDto['levels'] };
}

/** From an agent manager that does not know virtual machines. */
export function preMicrovmCapabilities(
  revision = 'sha256:current',
  sandboxedKvm = 'ready',
): HostIsolationCapabilitiesDto {
  const current = capabilities('ready', 'ready', revision, PROBED_AT, sandboxedKvm);
  const { microvm: _omitted, ...levels } = current.levels;

  return { ...current, levels: levels as HostIsolationCapabilitiesDto['levels'] };
}

export function microvmReady(revision = 'sha256:current'): HostIsolationCapabilitiesDto {
  return capabilities('ready', 'ready', revision, PROBED_AT, 'ready', 'ready');
}

/** The services for the isolation as they work together, without a database and an agent manager. */
export class IsolationServicesFixture {
  /** What the database knows about the workspace. */
  snapshotRow: Partial<ClientIsolationSnapshotEntity> | null = null;
  /** False when somebody else has stored the change first. */
  writeSucceeds = true;
  readonly host = {
    getIsolation: jest.fn().mockResolvedValue(capabilities()),
    probeIsolation: jest.fn().mockResolvedValue(capabilities()),
  };
  readonly clientsRepository = {
    findById: jest.fn().mockResolvedValue({ id: 'client-1', name: 'Workspace' }),
    listIds: jest.fn().mockResolvedValue(['client-1', 'client-2', 'client-3']),
  };
  readonly queryBuilder: Record<string, jest.Mock> = {};
  readonly snapshots = {
    findOne: jest.fn(async () => this.snapshotRow),
    find: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn(() => this.queryBuilder),
  };
  readonly live = { changed: jest.fn() };
  readonly publisher = { publish: jest.fn(), addListener: jest.fn() };

  readonly repository = new ClientIsolationSnapshotsRepository(this.snapshots as never);
  readonly observations = new IsolationObservationsService(
    this.repository,
    this.clientsRepository as never,
    this.publisher,
    this.live as never,
  );
  readonly summaries = new IsolationSummariesService(
    this.host as never,
    this.observations,
    this.clientsRepository as never,
    this.repository,
  );
  readonly plans = new IsolationPlansService(this.host as never, this.summaries, this.publisher);

  constructor() {
    for (const method of QUERY_METHODS) this.queryBuilder[method] = jest.fn(() => this.queryBuilder);

    this.queryBuilder.execute = jest.fn(async () =>
      this.writeSucceeds ? { affected: 1, raw: [{ client_id: 'client-1' }] } : { affected: 0, raw: [] },
    );
  }
}
