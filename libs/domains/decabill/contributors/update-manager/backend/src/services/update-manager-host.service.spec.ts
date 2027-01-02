import type { NodeExecutionApi, ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { UPDATE_MANAGER_PURPOSE } from '../constants/update-manager.constants';

import { UpdateManagerHostService } from './update-manager-host.service';

function service(overrides: Partial<ServiceRecord> = {}): ServiceRecord {
  return {
    id: 'item',
    sshPrivateKey: 'stored key',
    serverInfoSnapshot: { publicIp: '203.0.113.7' },
    ...overrides,
  } as ServiceRecord;
}

describe('UpdateManagerHostService', () => {
  const nodeExecution = { usesAgent: jest.fn(), exec: jest.fn() };
  const host = new UpdateManagerHostService(nodeExecution as unknown as NodeExecutionApi);
  const result = { exitCode: 0, stdout: 'done', stderr: '' };

  beforeEach(() => {
    jest.clearAllMocks();
    nodeExecution.usesAgent.mockResolvedValue(false);
    nodeExecution.exec.mockResolvedValue(result);
  });

  it('prefers the agent, which needs neither an address nor a key', async () => {
    const item = service({ sshPrivateKey: undefined, serverInfoSnapshot: undefined });

    nodeExecution.usesAgent.mockResolvedValue(true);

    await expect(host.run(item, 'true', { timeoutMs: 60_000 })).resolves.toBe(result);
    await expect(host.assertReachable(item)).resolves.toBeUndefined();
    await expect(host.isReachable(item)).resolves.toBe(true);
    expect(nodeExecution.exec).toHaveBeenCalledWith(item, 'true', {
      purpose: UPDATE_MANAGER_PURPOSE,
      timeoutMs: 60_000,
    });
  });

  it('uses the address of the server over SSH', async () => {
    const item = service();

    await host.run(item, 'true', { purpose: 'scan', timeoutMs: 5, waitForSshMs: 7 });

    expect(nodeExecution.exec).toHaveBeenCalledWith(item, 'true', {
      purpose: 'scan',
      timeoutMs: 5,
      sshHost: '203.0.113.7',
      waitForSshMs: 7,
    });
  });

  it.each([
    ['without an address', { serverInfoSnapshot: {} }, 'Service public IP is not available'],
    ['with a host name', { serverInfoSnapshot: { publicIp: 'host.example' } }, 'Service public IP is not available'],
    ['without a key', { sshPrivateKey: undefined }, 'SSH access is not available for this service'],
  ])('refuses a server %s', async (_, overrides: Partial<ServiceRecord>, message) => {
    const item = service(overrides);

    await expect(host.run(item, 'true', { timeoutMs: 60_000 })).rejects.toThrow(
      new BadRequestException('SSH access is not available for this service'),
    );
    await expect(host.assertReachable(item)).rejects.toThrow(message);
    await expect(host.isReachable(item)).resolves.toBe(false);
    expect(nodeExecution.exec).not.toHaveBeenCalled();
  });
});
