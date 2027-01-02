import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import {
  capabilities,
  microvmReady,
  preKvmCapabilities,
  preMicrovmCapabilities,
  IsolationServicesFixture,
} from '../testing/isolation-services.testing';
import { summarizeIsolation } from '../utils/isolation-capabilities.utils';

describe('IsolationPlansService', () => {
  let fixture: IsolationServicesFixture;

  beforeEach(() => {
    fixture = new IsolationServicesFixture();
  });

  it('recommends a ready microvm level and records weaker choices as overrides', async () => {
    fixture.host.getIsolation.mockResolvedValue(microvmReady());

    expect(summarizeIsolation(microvmReady()).availableLevels).toEqual([
      'microvm',
      'sandboxed-kvm',
      'sandboxed',
      'standard',
    ]);
    expect((await fixture.plans.planCreation('client-1', {})).resolution).toEqual({
      level: 'microvm',
      automaticSelection: 'microvm',
      selectionSource: 'automatic',
    });
    expect(
      (await fixture.plans.planCreation('client-1', { isolationLevel: 'sandboxed-kvm' })).resolution?.selectionSource,
    ).toBe('user-override');
  });

  it('rejects microvm on managers that predate the level', async () => {
    fixture.host.getIsolation.mockResolvedValue(preMicrovmCapabilities());

    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'microvm' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('publishes microVM runtime failures (message and machine-readable code)', async () => {
    fixture.host.getIsolation.mockResolvedValue(microvmReady());

    const plan = await fixture.plans.planCreation('client-1', {});

    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new Error('The microvm (KVM microVM) container could not be started: no /dev/kvm'),
    );
    expect(fixture.publisher.publish).toHaveBeenLastCalledWith(
      'agent.sandbox_creation_failed',
      expect.objectContaining({
        clientId: 'client-1',
        data: expect.objectContaining({ isolationLevel: 'microvm', runtime: 'runc' }),
      }),
    );

    fixture.publisher.publish.mockClear();
    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new BadRequestException({ statusCode: 400, message: 'reworded', code: 'E_ISOLATION_RUNTIME_FAILED' }),
    );
    expect(fixture.publisher.publish).toHaveBeenCalledTimes(1);

    fixture.publisher.publish.mockClear();
    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new ConflictException('An agent named env already exists'),
    );
    expect(fixture.publisher.publish).not.toHaveBeenCalled();
  });

  it('pins the current revision and the selecting user', async () => {
    const plan = await fixture.plans.planCreation('client-1', {}, 'user-1');

    expect(plan.forward).toEqual({
      capabilityRevision: 'sha256:current',
      isolationSelection: { selectedBy: 'user-1' },
    });
    expect(plan.resolution).toEqual({
      level: 'sandboxed',
      automaticSelection: 'sandboxed',
      selectionSource: 'automatic',
    });
  });

  it('forwards an explicit override', async () => {
    const plan = await fixture.plans.planCreation('client-1', { isolationLevel: 'standard' }, 'user-1');

    expect(plan.forward.isolationLevel).toBe('standard');
    expect(plan.resolution?.selectionSource).toBe('user-override');
  });

  it('rejects stale revisions and unavailable levels', async () => {
    await expect(fixture.plans.planCreation('client-1', { capabilityRevision: 'sha256:old' })).rejects.toBeInstanceOf(
      ConflictException,
    );

    fixture.host.getIsolation.mockResolvedValue(capabilities('ready', 'probe-failed'));

    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'sandboxed' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses hosts without the runc baseline and invalid levels', async () => {
    fixture.host.getIsolation.mockResolvedValue(capabilities('probe-failed', 'ready'));
    fixture.host.probeIsolation.mockResolvedValue(capabilities('probe-failed', 'ready'));

    await expect(fixture.plans.planCreation('client-1', {})).rejects.toBeInstanceOf(ServiceUnavailableException);

    fixture.host.getIsolation.mockResolvedValue(capabilities());

    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'vm' as never })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('re-probes instead of rejecting while the first probe is pending or the floor failed', async () => {
    fixture.host.getIsolation.mockResolvedValue(capabilities('probe-failed', 'probe-failed', 'sha256:pending', null));
    fixture.host.probeIsolation.mockResolvedValue(capabilities());

    const plan = await fixture.plans.planCreation('client-1', {});

    expect(fixture.host.probeIsolation).toHaveBeenCalledWith('client-1');
    expect(plan.resolution?.level).toBe('sandboxed');
    expect(plan.forward.capabilityRevision).toBe('sha256:current');

    fixture.host.getIsolation.mockResolvedValue(capabilities('probe-failed', 'ready', 'sha256:failed'));
    fixture.host.probeIsolation.mockResolvedValue(capabilities('probe-failed', 'ready', 'sha256:failed'));

    await expect(fixture.plans.planCreation('client-1', {})).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('keeps legacy agent managers working (standard only)', async () => {
    fixture.host.getIsolation.mockRejectedValue(new NotFoundException());

    await expect(fixture.plans.planCreation('client-1', {}, 'user-1')).resolves.toEqual({
      forward: { isolationSelection: { selectedBy: 'user-1' } },
      resolution: null,
      capabilities: null,
    });
    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'standard' })).resolves.toEqual(
      expect.objectContaining({ forward: expect.objectContaining({ isolationLevel: 'standard' }) }),
    );
    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'sandboxed' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'sandboxed-kvm' })).rejects.toThrow(
      "Isolation level 'sandboxed-kvm' is not available on this workspace",
    );
  });

  it('recommends sandboxed-kvm when ready and records weaker choices as overrides', async () => {
    const kvm = capabilities('ready', 'ready', 'sha256:current', '2026-10-15T20:00:00.000Z', 'ready');

    fixture.host.getIsolation.mockResolvedValue(kvm);

    expect((await fixture.plans.planCreation('client-1', {})).resolution).toEqual({
      level: 'sandboxed-kvm',
      automaticSelection: 'sandboxed-kvm',
      selectionSource: 'automatic',
    });
    expect(
      (await fixture.plans.planCreation('client-1', { isolationLevel: 'sandboxed' })).resolution?.selectionSource,
    ).toBe('user-override');
  });

  it('rejects sandboxed-kvm on managers that predate the level', async () => {
    fixture.host.getIsolation.mockResolvedValue(preKvmCapabilities());

    await expect(fixture.plans.planCreation('client-1', { isolationLevel: 'sandboxed-kvm' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(fixture.plans.planCreation('client-1', {})).resolves.toEqual(
      expect.objectContaining({ resolution: expect.objectContaining({ level: 'sandboxed' }) }),
    );
  });

  it('publishes overrides only', async () => {
    const automatic = await fixture.plans.planCreation('client-1', {});

    fixture.plans.notifyCreated('client-1', automatic, { id: 'agent-1' });
    expect(fixture.publisher.publish).not.toHaveBeenCalled();

    const override = await fixture.plans.planCreation('client-1', { isolationLevel: 'standard' });

    fixture.plans.notifyCreated('client-1', override, {
      id: 'agent-1',
      name: 'env',
      isolation: { level: 'standard', selection: { selectedBy: 'user-1' } },
    });
    expect(fixture.publisher.publish).toHaveBeenCalledWith('agent.isolation_overridden', {
      clientId: 'client-1',
      data: {
        agentId: 'agent-1',
        agentName: 'env',
        automaticSelection: 'sandboxed',
        effectiveSelection: 'standard',
        selectedBy: 'user-1',
        capabilityRevision: 'sha256:current',
      },
    });
  });

  it('publishes sandbox runtime failures but not validation errors', async () => {
    const plan = await fixture.plans.planCreation('client-1', {});

    fixture.plans.notifyCreationFailed('client-1', plan, 'env', new Error("Agent with name 'env' already exists"));
    expect(fixture.publisher.publish).not.toHaveBeenCalled();

    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new Error('The sandboxed (gVisor) container could not be started: boom'),
    );
    expect(fixture.publisher.publish).toHaveBeenCalledWith(
      'agent.sandbox_creation_failed',
      expect.objectContaining({
        clientId: 'client-1',
        data: expect.objectContaining({ agentName: 'env', isolationLevel: 'sandboxed', runtime: 'runsc-systrap' }),
      }),
    );
  });

  it('publishes sandboxed-kvm runtime failures (message and machine-readable code)', async () => {
    fixture.host.getIsolation.mockResolvedValue(
      capabilities('ready', 'ready', 'sha256:current', '2026-10-15T20:00:00.000Z', 'ready'),
    );
    const plan = await fixture.plans.planCreation('client-1', {});

    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new Error('The sandboxed-kvm (gVisor on KVM) container could not be started: no /dev/kvm'),
    );
    expect(fixture.publisher.publish).toHaveBeenLastCalledWith(
      'agent.sandbox_creation_failed',
      expect.objectContaining({
        clientId: 'client-1',
        data: expect.objectContaining({ isolationLevel: 'sandboxed-kvm', runtime: 'runsc-kvm' }),
      }),
    );

    fixture.publisher.publish.mockClear();
    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new BadRequestException({ statusCode: 400, message: 'reworded failure', code: 'E_ISOLATION_RUNTIME_FAILED' }),
    );
    expect(fixture.publisher.publish).toHaveBeenCalledTimes(1);
  });

  it('does not publish runtime failures of standard environments', async () => {
    const plan = await fixture.plans.planCreation('client-1', { isolationLevel: 'standard' });

    fixture.plans.notifyCreationFailed(
      'client-1',
      plan,
      'env',
      new BadRequestException({ statusCode: 400, message: 'x', code: 'E_ISOLATION_RUNTIME_FAILED' }),
    );
    expect(fixture.publisher.publish).not.toHaveBeenCalled();
  });
});
