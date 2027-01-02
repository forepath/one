import { BadRequestException, ConflictException, Logger, ServiceUnavailableException } from '@nestjs/common';

import { createStoredAgent } from '../testing/agent-hooks.testing';
import { type AgentServices, createAgentServices, describeHost } from '../testing/agent-services.testing';

describe('AgentIsolationService', () => {
  let services: AgentServices;
  let docker: AgentServices['containers'];
  let repository: AgentServices['agents'];
  let isolation: AgentServices['host'];
  const create = (change = {}) => services.creation.create({ name: 'env', ...change });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    services = createAgentServices({ microvmImage: 'registry.example/worker-microvm:test' });
    docker = services.containers;
    repository = services.agents;
    isolation = services.host;
    isolation.getCapabilitiesForCreation.mockResolvedValue(describeHost({ sandboxed: 'ready' }));
  });

  afterEach(() => jest.restoreAllMocks());

  it('defaults to the recommended (sandboxed) level and runs the container on gVisor', async () => {
    const created = await create({ isolationSelection: { selectedBy: 'user-1' } });

    expect(docker.createContainer).toHaveBeenCalledWith(expect.objectContaining({ runtime: 'runsc-systrap' }));
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        isolationLevel: 'sandboxed',
        isolationSelection: expect.objectContaining({
          automaticSelection: 'sandboxed',
          effectiveSelection: 'sandboxed',
          selectionSource: 'automatic',
          selectedBy: 'user-1',
          capabilityRevision: 'sha256:current',
        }),
      }),
    );
    expect(created.isolation).toEqual(
      expect.objectContaining({
        level: 'sandboxed',
        runtime: 'runsc-systrap',
      }),
    );
    expect(isolation.recordRuntimeSuccess).toHaveBeenCalledWith('sandboxed');
  });

  it('defaults to standard on runc-only hosts (unchanged behaviour)', async () => {
    isolation.getCapabilitiesForCreation.mockResolvedValue(describeHost());

    await create();

    expect(docker.createContainer.mock.calls[0][0].runtime).toBeUndefined();
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ isolationLevel: 'standard' }));
  });

  it('records an explicit standard selection as a user override', async () => {
    await create({ isolationLevel: 'standard' });

    expect(docker.createContainer.mock.calls[0][0].runtime).toBeUndefined();
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        isolationLevel: 'standard',
        isolationSelection: expect.objectContaining({
          selectionSource: 'user-override',
          automaticSelection: 'sandboxed',
        }),
      }),
    );
  });

  it('rejects stale capability revisions before provisioning anything', async () => {
    await expect(create({ capabilityRevision: 'sha256:old' })).rejects.toBeInstanceOf(ConflictException);
    expect(docker.createContainer).not.toHaveBeenCalled();
  });

  it('rejects an unavailable sandboxed level instead of downgrading', async () => {
    isolation.getCapabilitiesForCreation.mockResolvedValue(describeHost({ sandboxed: 'probe-failed' }));

    await expect(create({ isolationLevel: 'sandboxed' })).rejects.toBeInstanceOf(ConflictException);
    expect(docker.createContainer).not.toHaveBeenCalled();
  });

  it('refuses hosts whose runc baseline is not ready', async () => {
    isolation.getCapabilitiesForCreation.mockResolvedValue(
      describeHost({ standard: 'probe-failed', sandboxed: 'ready' }),
    );

    await expect(create()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects unknown isolation levels', async () => {
    await expect(create({ isolationLevel: 'vm' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('never retries a failed sandboxed container on runc', async () => {
    docker.createContainer.mockRejectedValue(new Error('runsc: unsupported syscall'));

    await expect(create()).rejects.toThrow(/sandboxed \(gVisor\) container could not be started/);
    expect(docker.createContainer).toHaveBeenCalledTimes(1);
    expect(isolation.recordRuntimeFailure).toHaveBeenCalledWith('sandboxed');
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('reports a failed sandboxed container with a machine-readable code (message unchanged)', async () => {
    docker.createContainer.mockRejectedValue(new Error('runsc: unsupported syscall'));

    const error = (await create().catch((e: unknown) => e)) as BadRequestException;

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      code: 'E_ISOLATION_RUNTIME_FAILED',
      isolationLevel: 'sandboxed',
      message:
        'The sandboxed (gVisor) container could not be started: runsc: unsupported syscall. ' +
        'The environment was not created; retry or explicitly choose the standard isolation level.',
    });
  });

  describe('sandboxed-kvm', () => {
    beforeEach(() => {
      isolation.getCapabilitiesForCreation.mockResolvedValue(
        describeHost({ sandboxed: 'ready', sandboxedKvm: 'ready' }),
      );
    });

    it('defaults to sandboxed-kvm when it is the strongest ready level', async () => {
      const created = await create();

      expect(docker.createContainer).toHaveBeenCalledWith(expect.objectContaining({ runtime: 'runsc-kvm' }));
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          isolationLevel: 'sandboxed-kvm',
          isolationSelection: expect.objectContaining({
            automaticSelection: 'sandboxed-kvm',
            effectiveSelection: 'sandboxed-kvm',
            selectionSource: 'automatic',
          }),
        }),
      );
      expect(created.isolation).toEqual(
        expect.objectContaining({
          level: 'sandboxed-kvm',
          runtime: 'runsc-kvm',
        }),
      );
      expect(isolation.recordRuntimeSuccess).toHaveBeenCalledWith('sandboxed-kvm');
    });

    it('records an explicit sandboxed selection as an override of sandboxed-kvm', async () => {
      await create({ isolationLevel: 'sandboxed' });

      expect(docker.createContainer).toHaveBeenCalledWith(expect.objectContaining({ runtime: 'runsc-systrap' }));
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          isolationLevel: 'sandboxed',
          isolationSelection: expect.objectContaining({
            selectionSource: 'user-override',
            automaticSelection: 'sandboxed-kvm',
          }),
        }),
      );
    });

    it('rejects sandboxed-kvm when it is not ready instead of downgrading', async () => {
      isolation.getCapabilitiesForCreation.mockResolvedValue(describeHost({ sandboxed: 'ready' }));

      await expect(create({ isolationLevel: 'sandboxed-kvm' })).rejects.toBeInstanceOf(ConflictException);
      expect(docker.createContainer).not.toHaveBeenCalled();
    });

    it('never retries a failed sandboxed-kvm container on another runtime', async () => {
      docker.createContainer.mockRejectedValue(
        new Error('opening device file for platform "kvm": error opening KVM device file (/dev/kvm)'),
      );

      const error = (await create().catch((e: unknown) => e)) as BadRequestException;

      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.message).toMatch(/^The sandboxed-kvm \(gVisor on KVM\) container could not be started: /);
      expect(error.getResponse()).toEqual(
        expect.objectContaining({ code: 'E_ISOLATION_RUNTIME_FAILED', isolationLevel: 'sandboxed-kvm' }),
      );
      expect(docker.createContainer).toHaveBeenCalledTimes(1);
      expect(isolation.recordRuntimeFailure).toHaveBeenCalledWith('sandboxed-kvm');
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('microvm', () => {
    beforeEach(() => {
      isolation.getCapabilitiesForCreation.mockResolvedValue(
        describeHost({ sandboxed: 'ready', sandboxedKvm: 'ready', microvm: 'ready' }),
      );
    });

    it('defaults to microvm when it is the strongest ready level and runs the microVM image on runc', async () => {
      const created = await create();
      const options = docker.createContainer.mock.calls[0][0];

      expect(services.images.ensureImageExists).toHaveBeenCalledWith(
        'registry.example/worker-microvm:test',
        expect.any(Function),
      );
      expect(options).toEqual(
        expect.objectContaining({ image: 'registry.example/worker-microvm:test', runtime: 'runc', microvm: true }),
      );
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          isolationLevel: 'microvm',
          isolationSelection: expect.objectContaining({ automaticSelection: 'microvm', selectionSource: 'automatic' }),
        }),
      );
      expect(created.isolation).toEqual(expect.objectContaining({ level: 'microvm', runtime: 'runc' }));
      expect(isolation.recordRuntimeSuccess).toHaveBeenCalledWith('microvm');
    });

    it('records sandboxed-kvm as an override of microvm and keeps the provider image', async () => {
      await create({ isolationLevel: 'sandboxed-kvm' });

      const options = docker.createContainer.mock.calls[0][0];

      expect(options).toEqual(expect.objectContaining({ image: 'worker:latest', runtime: 'runsc-kvm' }));
      expect(options.microvm).toBeUndefined();
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          isolationSelection: expect.objectContaining({
            selectionSource: 'user-override',
            automaticSelection: 'microvm',
          }),
        }),
      );
    });

    it('rejects microvm when it is not ready instead of downgrading', async () => {
      isolation.getCapabilitiesForCreation.mockResolvedValue(
        describeHost({ sandboxed: 'ready', sandboxedKvm: 'ready' }),
      );

      await expect(create({ isolationLevel: 'microvm' })).rejects.toBeInstanceOf(ConflictException);
      expect(docker.createContainer).not.toHaveBeenCalled();
    });

    it('never retries a failed microVM on another level and reports a machine-readable code', async () => {
      docker.createContainer.mockRejectedValue(new Error('error gathering device information: /dev/kvm'));

      const error = (await create().catch((e: unknown) => e)) as BadRequestException;

      expect(error.getResponse()).toEqual(
        expect.objectContaining({
          code: 'E_ISOLATION_RUNTIME_FAILED',
          isolationLevel: 'microvm',
          message: expect.stringMatching(/^The microvm \(KVM microVM\) container could not be started: /),
        }),
      );
      expect(docker.createContainer).toHaveBeenCalledTimes(1);
      expect(isolation.recordRuntimeFailure).toHaveBeenCalledWith('microvm');
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  it('names the worker after the pre-assigned agent id', async () => {
    const created = await create();
    const options = docker.createContainer.mock.calls[0][0];

    expect(options.name).toBe(`agenstra-worker-${created.id}`);
    expect(options.labels).toEqual({ 'io.agenstra.agent-id': created.id, 'io.agenstra.worker': '1' });
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ id: created.id }));
  });

  it('blames the level when the assistant never gets ready', async () => {
    services.agentAssistants.waitForHealthy.mockRejectedValue(new Error('timeout'));

    await expect(create()).rejects.toThrow(/sandboxed \(gVisor\) container could not be started: timeout/);
    expect(isolation.recordRuntimeFailure).toHaveBeenCalledWith('sandboxed');
  });

  describe('of a stored environment', () => {
    const describeRuntime = (agent: Parameters<typeof createStoredAgent>[0], network?: string): string =>
      createAgentServices({ network }).isolation.describe(createStoredAgent(agent)).runtime;

    it('is the standard level for environments of earlier releases', () => {
      expect(services.isolation.describe(createStoredAgent())).toEqual({
        level: 'standard',
        runtime: 'runc',
        selection: null,
      });
    });

    it('has another runtime behind a guard and in the network of the agent manager', () => {
      expect(describeRuntime({ isolationLevel: 'sandboxed' })).toBe('runsc-systrap');
      expect(describeRuntime({ isolationLevel: 'sandboxed' }, 'agents')).toBe('runsc-systrap-hostnet');
      expect(describeRuntime({ isolationLevel: 'sandboxed-kvm', egressGuardContainerId: 'guard-1' })).toBe(
        'runsc-kvm-hostnet',
      );
      expect(describeRuntime({ isolationLevel: 'microvm' }, 'agents')).toBe('runc');
    });
  });
});
