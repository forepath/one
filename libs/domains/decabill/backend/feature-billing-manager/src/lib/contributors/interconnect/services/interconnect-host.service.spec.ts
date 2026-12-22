import { KEY_A, item } from './__fixtures__/interconnect-service.fixtures';
import { InterconnectHostService } from './interconnect-host.service';

describe('InterconnectHostService', () => {
  const nodeExecution = { usesAgent: jest.fn(), exec: jest.fn() };
  const service = new InterconnectHostService(nodeExecution as never);

  beforeEach(() => {
    jest.clearAllMocks();
    nodeExecution.usesAgent.mockResolvedValue(false);
  });

  it('runs over SSH to the literal public IP (agent when connected), refusing poisoned addresses', async () => {
    nodeExecution.exec.mockResolvedValue({ code: 0, stdout: '@@tooling\ninstalled\n@@end\n', transport: 'ssh' });

    await service.detect(item() as never);
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      expect.objectContaining({ id: item().id }),
      expect.stringContaining('@@wgdump'),
      expect.objectContaining({ sshHost: '203.0.113.10', purpose: 'interconnect' }),
    );

    nodeExecution.usesAgent.mockResolvedValue(true);
    await service.detect(item() as never);
    expect(nodeExecution.exec.mock.calls[1][2]).not.toHaveProperty('sshHost');

    nodeExecution.usesAgent.mockResolvedValue(false);
    await expect(
      service.detect(item({ serverInfoSnapshot: { publicIp: '1.2.3.4; reboot' } }) as never),
    ).rejects.toThrow('Service public IP is not available');
  });

  it('fails detection without the end marker', async () => {
    nodeExecution.exec.mockResolvedValue({ code: 1, stdout: '@@tooling\n', transport: 'ssh' });

    await expect(service.detect(item() as never)).rejects.toThrow('Interconnect detection failed');
  });

  it('installs durably and reads back only the public key and the WireGuard probe', async () => {
    nodeExecution.exec.mockResolvedValue({
      code: 0,
      stdout: `INTERCONNECT_WIREGUARD_UNAVAILABLE\nINTERCONNECT_PUBLIC_KEY ${KEY_A}\nINTERCONNECT_TOOLING_READY\n`,
      transport: 'ssh',
    });

    await expect(service.install(item() as never)).resolves.toEqual({ publicKey: KEY_A, wireguardAvailable: false });
    expect(nodeExecution.exec.mock.calls[0][2]).toMatchObject({ mode: 'durable', purpose: 'interconnect-setup' });

    nodeExecution.exec.mockResolvedValue({ code: 1, stdout: '', transport: 'ssh' });
    await expect(service.install(item() as never)).rejects.toThrow('install failed');
  });

  it('runs tooling in the background once, recording failures', async () => {
    let release: (value: unknown) => void = () => undefined;

    nodeExecution.exec.mockReturnValue(new Promise((resolve) => (release = resolve)));

    const onFailure = jest.fn();

    expect(service.startTooling(item() as never, 'install', { onFailure })).toBe(true);
    expect(service.startTooling(item() as never, 'install')).toBe(false);
    expect(service.toolingRunKind(item().id)).toBe('install');

    release({ code: 2, stdout: '', transport: 'ssh' });
    await service.waitForTooling(item().id);

    expect(onFailure).toHaveBeenCalled();
    expect(service.toolingFailure(item().id)).toMatchObject({ message: expect.stringContaining('exit 2') });
    expect(service.isToolingBusy(item().id)).toBe(false);
  });

  it('reports FRR installs: ready, foreign configuration, unavailable', async () => {
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: 'INTERCONNECT_FRR_READY\n', transport: 'ssh' });
    expect(await service.installFrr(item() as never)).toBe('ready');
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: 'INTERCONNECT_FRR_FOREIGN\n', transport: 'ssh' });
    expect(await service.installFrr(item() as never)).toBe('foreign');
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: 'INTERCONNECT_FRR_UNAVAILABLE\n', transport: 'ssh' });
    expect(await service.installFrr(item() as never)).toBe('unavailable');
  });

  it('shares one FRR install between concurrent reconciles of a server', async () => {
    let finish: (value: unknown) => void = () => undefined;

    nodeExecution.exec.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const first = service.installFrr(item() as never);
    const second = service.installFrr(item() as never);

    finish({ code: 0, stdout: 'INTERCONNECT_FRR_READY\n', transport: 'ssh' });

    await expect(Promise.all([first, second])).resolves.toEqual(['ready', 'ready']);
    expect(nodeExecution.exec).toHaveBeenCalledTimes(1);
  });
});
