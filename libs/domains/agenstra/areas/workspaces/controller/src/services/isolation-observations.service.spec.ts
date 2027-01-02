import {
  capabilities,
  microvmReady,
  preKvmCapabilities,
  preMicrovmCapabilities,
  IsolationServicesFixture,
} from '../testing/isolation-services.testing';

describe('IsolationObservationsService', () => {
  let fixture: IsolationServicesFixture;

  beforeEach(() => {
    fixture = new IsolationServicesFixture();
  });

  it('publishes microvm availability and loss with its own events and records the state', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      standardState: 'ready',
      sandboxedState: 'ready',
      sandboxedKvmState: 'ready',
      microvmState: 'unsupported',
    };

    await fixture.observations.observe('client-1', microvmReady('sha256:vm'));

    expect(fixture.publisher.publish.mock.calls.map((call) => call[0])).toEqual(['isolation.microvm_available']);
    expect(fixture.publisher.publish).toHaveBeenCalledWith(
      'isolation.microvm_available',
      expect.objectContaining({
        clientId: 'client-1',
        data: expect.objectContaining({
          level: 'microvm',
          runtime: 'runc',
          previousState: 'unsupported',
          recommendedLevel: 'microvm',
        }),
      }),
    );
    expect(fixture.queryBuilder['set']).toHaveBeenCalledWith(expect.objectContaining({ microvmState: 'ready' }));

    fixture.publisher.publish.mockClear();
    fixture.snapshotRow = { ...fixture.snapshotRow, revision: 'sha256:vm', microvmState: 'ready' };

    await fixture.observations.observe(
      'client-1',
      capabilities('ready', 'ready', 'sha256:novm', '2026-10-15T20:00:00.000Z', 'ready', 'probe-failed'),
    );

    expect(fixture.publisher.publish.mock.calls.map((call) => call[0])).toEqual(['isolation.microvm_unavailable']);
  });

  it('does not publish microvm events for managers without the level', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      standardState: 'ready',
      sandboxedState: 'ready',
      sandboxedKvmState: 'ready',
    };

    await fixture.observations.observe('client-1', preMicrovmCapabilities('sha256:new'));

    expect(fixture.publisher.publish).not.toHaveBeenCalled();
    expect(fixture.queryBuilder['set']).toHaveBeenCalledWith(expect.objectContaining({ microvmState: null }));
  });

  it('ignores capabilities of a pending probe', async () => {
    await fixture.observations.observe('client-1', capabilities('ready', 'ready', 'sha256:x', null));

    expect(fixture.snapshots.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('publishes sandbox availability on first observation', async () => {
    await fixture.observations.observe('client-1', capabilities());

    expect(fixture.publisher.publish).toHaveBeenCalledTimes(1);
    expect(fixture.publisher.publish).toHaveBeenCalledWith(
      'isolation.sandbox_available',
      expect.objectContaining({
        clientId: 'client-1',
        data: expect.objectContaining({
          clientName: 'Workspace',
          level: 'sandboxed',
          state: 'ready',
          previousState: null,
        }),
      }),
    );
  });

  it('publishes nothing for an unchanged revision', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:current',
      standardState: 'ready',
      sandboxedState: 'ready',
    };

    await fixture.observations.observe('client-1', capabilities());

    expect(fixture.snapshots.createQueryBuilder).not.toHaveBeenCalled();
    expect(fixture.publisher.publish).not.toHaveBeenCalled();
  });

  it('publishes sandbox loss and runc baseline failures', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      standardState: 'ready',
      sandboxedState: 'ready',
    };

    await fixture.observations.observe('client-1', capabilities('probe-failed', 'probe-failed', 'sha256:new'));

    const types = fixture.publisher.publish.mock.calls.map((call) => call[0]);

    expect(types).toEqual(['isolation.sandbox_unavailable', 'isolation.baseline_failed']);
    expect(fixture.queryBuilder['where']).toHaveBeenCalledWith('client_id = :clientId AND revision = :revision', {
      clientId: 'client-1',
      revision: 'sha256:old',
    });
  });

  it('publishes sandboxed-kvm availability and loss with its own events', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      standardState: 'ready',
      sandboxedState: 'ready',
      sandboxedKvmState: 'unsupported',
    };

    await fixture.observations.observe(
      'client-1',
      capabilities('ready', 'ready', 'sha256:kvm', '2026-10-15T20:00:00.000Z', 'ready'),
    );

    expect(fixture.publisher.publish).toHaveBeenCalledTimes(1);
    expect(fixture.publisher.publish).toHaveBeenCalledWith(
      'isolation.sandbox_kvm_available',
      expect.objectContaining({
        clientId: 'client-1',
        data: expect.objectContaining({
          level: 'sandboxed-kvm',
          runtime: 'runsc-kvm',
          state: 'ready',
          previousState: 'unsupported',
          recommendedLevel: 'sandboxed-kvm',
        }),
      }),
    );
    expect(fixture.queryBuilder['set']).toHaveBeenCalledWith(expect.objectContaining({ sandboxedKvmState: 'ready' }));

    fixture.publisher.publish.mockClear();
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:kvm',
      standardState: 'ready',
      sandboxedState: 'ready',
      sandboxedKvmState: 'ready',
    };

    await fixture.observations.observe(
      'client-1',
      capabilities('ready', 'ready', 'sha256:nokvm', '2026-10-15T20:00:00.000Z', 'probe-failed'),
    );

    expect(fixture.publisher.publish.mock.calls.map((call) => call[0])).toEqual(['isolation.sandbox_kvm_unavailable']);
  });

  it('does not publish sandboxed-kvm events for snapshots of managers without the level', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      standardState: 'ready',
      sandboxedState: 'ready',
    };

    await fixture.observations.observe('client-1', preKvmCapabilities('sha256:new'));

    expect(fixture.publisher.publish).not.toHaveBeenCalled();
    expect(fixture.queryBuilder['set']).toHaveBeenCalledWith(expect.objectContaining({ sandboxedKvmState: null }));
  });

  it('treats check-only placeholder rows as a first observation', async () => {
    fixture.snapshotRow = { clientId: 'client-1', revision: null, standardState: null, sandboxedState: null };

    await fixture.observations.observe('client-1', capabilities());

    expect(fixture.queryBuilder['where']).toHaveBeenCalledWith(
      'client_id = :clientId AND revision IS NULL',
      expect.anything(),
    );
    expect(fixture.publisher.publish).toHaveBeenCalledWith(
      'isolation.sandbox_available',
      expect.objectContaining({ clientId: 'client-1', data: expect.anything() }),
    );
  });

  it('does not publish when another observer recorded the transition first', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      standardState: 'ready',
      sandboxedState: 'unsupported',
    };
    fixture.writeSucceeds = false;

    await fixture.observations.observe('client-1', capabilities());

    expect(fixture.publisher.publish).not.toHaveBeenCalled();
  });
});
