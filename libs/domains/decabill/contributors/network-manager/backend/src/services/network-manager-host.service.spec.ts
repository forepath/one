import { CHANGE_ID, detectOutput } from '../testing/network-detect.testing';
import { changeFailureMessage } from '../utils/network-change-scripts.utils';

import { NetworkManagerHostService } from './network-manager-host.service';

jest.useFakeTimers({ advanceTimers: true });

describe('NetworkManagerHostService', () => {
  const nodeExecution = { usesAgent: jest.fn(), exec: jest.fn() };
  const service = new NetworkManagerHostService(nodeExecution as never, { findInterfaceOwner: () => null } as never);
  const item = { id: 'item-1', sshPrivateKey: 'KEY', serverInfoSnapshot: { publicIp: '203.0.113.10' } };
  const change = { changeId: CHANGE_ID, rollbackSeconds: 120, files: [], apply: 'true', rollback: 'true' };

  beforeEach(() => {
    jest.clearAllMocks();
    nodeExecution.usesAgent.mockResolvedValue(false);
  });

  it('runs over SSH with the literal public IP, through the agent when connected', async () => {
    nodeExecution.exec.mockResolvedValue({ code: 0, stdout: detectOutput(), transport: 'ssh' });

    const state = await service.detect(item as never);

    expect(state.activeBackend).toBe('ufw');
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      item,
      expect.any(String),
      expect.objectContaining({ sshHost: '203.0.113.10', purpose: 'network-manager' }),
    );

    nodeExecution.usesAgent.mockResolvedValue(true);
    await service.detect(item as never);
    expect(nodeExecution.exec.mock.calls[1][2]).not.toHaveProperty('sshHost');
  });

  it('refuses poisoned addresses', async () => {
    await expect(
      service.detect({ ...item, serverInfoSnapshot: { publicIp: '1.2.3.4; reboot' } } as never),
    ).rejects.toThrow('Service public IP is not available');
  });

  it('fails detection without the end marker', async () => {
    nodeExecution.exec.mockResolvedValue({ code: 1, stdout: '@@os\nx', transport: 'ssh' });

    await expect(service.detect(item as never)).rejects.toThrow('Network detection failed');
  });

  it('confirms an applied change through a second execution', async () => {
    nodeExecution.exec
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_APPLIED\n', transport: 'ssh' })
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_CONFIRMED\n', transport: 'ssh' });

    await expect(service.applyWithConfirmation(item as never, change)).resolves.toEqual({ outcome: 'applied' });
    expect(nodeExecution.exec).toHaveBeenCalledTimes(2);
    expect(nodeExecution.exec.mock.calls[1][1]).toContain(`decabill-network-rollback-${CHANGE_ID}.timer`);
    expect(nodeExecution.exec.mock.calls[0][2]).not.toHaveProperty('mode');
  });

  it('runs sensitive changes as sensitive executions (the confirmation carries no secrets)', async () => {
    nodeExecution.exec
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_APPLIED\n', transport: 'agent' })
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_CONFIRMED\n', transport: 'agent' });

    await service.applyWithConfirmation(item as never, { ...change, sensitive: true });

    expect(nodeExecution.exec.mock.calls[0][2]).toMatchObject({ sensitive: true });
    expect(nodeExecution.exec.mock.calls[1][2]).not.toHaveProperty('sensitive');
  });

  it('never confirms a change whose run was interrupted', async () => {
    nodeExecution.exec.mockRejectedValueOnce(new Error('connection reset'));

    await expect(service.applyWithConfirmation(item as never, change)).resolves.toMatchObject({
      outcome: 'rollback_pending',
    });
    expect(nodeExecution.exec).toHaveBeenCalledTimes(1);
  });

  it('reports the reason of the server in one bounded line, never for sensitive changes', () => {
    const base = 'The change could not be applied on the server';

    expect(changeFailureMessage('\nError: Nexthop has invalid gateway.\nrestored\n')).toBe(
      `${base}: Error: Nexthop has invalid gateway.`,
    );
    expect(changeFailureMessage('RTNETLINK answers: File exists')).toBe(`${base}: RTNETLINK answers: File exists`);
    expect(changeFailureMessage('first\n\u001b[31mlast\u0007')).toBe(`${base}: [31mlast`);
    expect(changeFailureMessage('x'.repeat(5000)).length).toBeLessThan(300);
    expect(changeFailureMessage('Error: secret', true)).toBe(base);
    expect(changeFailureMessage(undefined)).toBe(base);
  });

  it('reports a failed apply and cleans up its markers', async () => {
    nodeExecution.exec
      .mockResolvedValueOnce({ code: 3, stdout: 'NETWORK_CHANGE_FAILED\n', stderr: 'ERROR: bad', transport: 'ssh' })
      .mockResolvedValueOnce({ code: 0, stdout: '', transport: 'ssh' });

    await expect(service.applyWithConfirmation(item as never, change)).resolves.toMatchObject({ outcome: 'failed' });
    expect(nodeExecution.exec.mock.calls[1][1]).toContain(`rm -f /etc/decabill/network/pending/${CHANGE_ID}.*`);
  });

  it('leaves the rollback to the host when the confirmation cannot reach the server', async () => {
    nodeExecution.exec
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_APPLIED\n', transport: 'ssh' })
      .mockRejectedValueOnce(new Error('timeout'));

    await expect(service.applyWithConfirmation(item as never, change)).resolves.toMatchObject({
      outcome: 'rollback_pending',
    });
  });

  it('reports a rollback the confirmation found', async () => {
    nodeExecution.exec
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_APPLIED\n', transport: 'ssh' })
      .mockResolvedValueOnce({ code: 0, stdout: 'NETWORK_CHANGE_ROLLED_BACK\n', transport: 'ssh' })
      .mockResolvedValueOnce({ code: 0, stdout: '', transport: 'ssh' });

    await expect(service.applyWithConfirmation(item as never, change)).resolves.toMatchObject({
      outcome: 'rolled_back',
    });
  });

  it('reports a change refused by the host lock without confirming', async () => {
    nodeExecution.exec.mockResolvedValueOnce({ code: 4, stdout: 'NETWORK_CHANGE_BUSY\n', transport: 'ssh' });

    await expect(service.applyWithConfirmation(item as never, change)).resolves.toMatchObject({ outcome: 'busy' });
    expect(nodeExecution.exec).toHaveBeenCalledTimes(1);
  });

  it('recovers stale changes without waiting for the change lock', async () => {
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: `NETWORK_RECOVERED ${CHANGE_ID}\n`, transport: 'ssh' });

    await expect(service.recoverStaleChanges(item as never)).resolves.toEqual([CHANGE_ID]);
    expect(nodeExecution.exec.mock.calls[0][1]).toContain('flock -n 8 || exit 0');

    nodeExecution.exec.mockRejectedValueOnce(new Error('down'));
    await expect(service.recoverStaleChanges(item as never)).resolves.toEqual([]);
  });

  it('runs one tooling job per server in the background', async () => {
    let resolve: (value: unknown) => void = () => undefined;

    nodeExecution.exec.mockReturnValue(new Promise((r) => (resolve = r)));

    expect(service.startTooling(item as never, 'install')).toBe(true);
    expect(service.startTooling(item as never, 'install')).toBe(false);
    expect(service.isToolingBusy('item-1')).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(nodeExecution.exec.mock.calls[0][2]).toMatchObject({ purpose: 'network-manager-setup', mode: 'durable' });

    resolve({ code: 0, stdout: 'NETWORK_TOOLING_READY\n', transport: 'ssh' });
    await jest.runAllTimersAsync();
    expect(service.isToolingBusy('item-1')).toBe(false);
  });

  it('reports tooling failures', async () => {
    const onFailure = jest.fn();

    nodeExecution.exec.mockResolvedValue({ code: 1, stdout: '', transport: 'ssh' });
    service.startTooling(item as never, 'uninstall', onFailure);
    await jest.runAllTimersAsync();

    expect(onFailure).toHaveBeenCalledWith(expect.any(Error));
  });

  it('records install failures for the readiness and clears them on the next install', async () => {
    const other = { ...item, id: 'item-2' };

    nodeExecution.exec.mockResolvedValue({ code: 1, stdout: '', transport: 'ssh' });
    service.startTooling(other as never, 'install');
    expect(service.toolingRunKind('item-2')).toBe('install');
    await service.waitForTooling('item-2');
    await jest.runAllTimersAsync();

    expect(service.toolingRunKind('item-2')).toBeNull();
    expect(service.toolingFailure('item-2')).toMatchObject({ message: expect.stringContaining('install failed') });

    nodeExecution.exec.mockResolvedValue({ code: 0, stdout: 'NETWORK_TOOLING_READY\n', transport: 'ssh' });
    service.startTooling(other as never, 'install');
    expect(service.toolingFailure('item-2')).toBeNull();
    await service.waitForTooling('item-2');
    await jest.runAllTimersAsync();
    expect(service.toolingFailure('item-2')).toBeNull();
    await expect(service.waitForTooling('item-2')).resolves.toBeUndefined();
  });
});
