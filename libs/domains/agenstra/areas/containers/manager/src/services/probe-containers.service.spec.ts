import { IsolationReasonCode } from '@agenstra/containers-api';
import { Logger } from '@nestjs/common';

import { ProbeContainersService } from './probe-containers.service';

describe('ProbeContainersService', () => {
  const removed: string[] = [];
  const docker = {
    createVolume: jest.fn().mockResolvedValue({}),
    getContainer: (id: string) => ({ remove: async () => void removed.push(id) }),
    getVolume: (name: string) => ({ remove: async () => void removed.push(name) }),
    listContainers: jest.fn(),
    listVolumes: jest.fn(),
  };
  const images = { ensureImageExists: jest.fn().mockResolvedValue(undefined) };
  const service = new ProbeContainersService(docker as never, images as never, {} as never);

  beforeEach(() => {
    removed.length = 0;
    images.ensureImageExists.mockResolvedValue(undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('removes everything after a check, the last container first', async () => {
    const result = await service.runProbeScaffold(['a:1'], 1000, async ({ track }) => {
      track({ id: 'first' } as never);
      track({ id: 'second' } as never);

      return { ok: true };
    });

    expect(result).toEqual({ ok: true });
    expect(removed).toEqual(['second', 'first', expect.stringContaining('agenstra-isolation-probe-')]);
  });

  it('starts nothing without the image', async () => {
    images.ensureImageExists.mockRejectedValue(new Error('registry is down'));

    const body = jest.fn();

    await expect(service.runProbeScaffold(['a:1'], 1000, body)).resolves.toMatchObject({
      ok: false,
      reasonCode: IsolationReasonCode.PROBE_IMAGE_UNAVAILABLE,
    });
    expect(body).not.toHaveBeenCalled();
  });

  it('gives up after the timeout and still removes what a late step creates', async () => {
    let goOn: () => void = () => undefined;
    const result = await service.runProbeScaffold(['a:1'], 10, async ({ track }) => {
      await new Promise<void>((resolve) => (goOn = resolve));
      track({ id: 'late' } as never);

      return { ok: true };
    });

    expect(result).toMatchObject({ ok: false, reasonCode: IsolationReasonCode.PROBE_TIMEOUT });

    goOn();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(removed).toContain('late');
  });

  it('recognizes a host without virtualization by the error of the runtime', () => {
    expect(service.probeFailure('E_PROBE_START_FAILED', 'no start', new Error('open /dev/kvm: no such file'))).toEqual({
      ok: false,
      reasonCode: IsolationReasonCode.KVM_UNAVAILABLE,
      reason: 'The KVM device (/dev/kvm) is not available on this host',
    });
    expect(service.probeFailure('E_PROBE_START_FAILED', 'no start', null)).toEqual({
      ok: false,
      reasonCode: 'E_PROBE_START_FAILED',
      reason: 'no start',
    });
  });

  it('removes what an interrupted check has left', async () => {
    docker.listContainers.mockResolvedValue([{ Id: 'old' }]);
    docker.listVolumes.mockResolvedValue({ Volumes: [{ Name: 'old-volume' }] });

    await expect(service.removeStaleIsolationProbes()).resolves.toBe(1);
    expect(removed).toEqual(['old', 'old-volume']);
  });
});
