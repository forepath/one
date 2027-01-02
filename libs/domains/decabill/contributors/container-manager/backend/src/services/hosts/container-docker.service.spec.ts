import { DOCKER_ENSURE_SCRIPT } from '../../constants/docker-setup.constants';

import { ContainerDockerService } from './container-docker.service';

describe('ContainerDockerService', () => {
  const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' };
  const item = { id: 'item-1', sshPrivateKey: 'KEY', serverInfoSnapshot: { publicIp: '1.2.3.4' } };
  const services = { findByIdAndSubscriptionId: jest.fn() };
  const nodeExecution = { usesAgent: jest.fn(), exec: jest.fn() };
  const service = new ContainerDockerService(services as never, nodeExecution as never);
  const settle = async (): Promise<void> => await new Promise((resolve) => setImmediate(resolve));

  beforeEach(() => {
    jest.resetAllMocks();
    services.findByIdAndSubscriptionId.mockResolvedValue(item);
    nodeExecution.usesAgent.mockResolvedValue(false);
    nodeExecution.exec.mockResolvedValue({ code: 1, stdout: '', stderr: '' });
  });

  it('works once per server in the background and reports a failure', async () => {
    const onFailure = jest.fn();

    expect(service.startEnsureDocker(ctx, onFailure)).toBe(true);
    expect(service.startEnsureDocker(ctx, onFailure)).toBe(false);
    expect(service.isInstalling('item-1')).toBe(true);
    await settle();

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure.mock.calls[0][0].message).toBe('Docker could not be installed on the host (exit 1)');
    expect(service.isInstalling('item-1')).toBe(false);
  });

  it('waits for the server over SSH, and not when the node agent is connected', async () => {
    await expect(service.ensureDocker(ctx)).rejects.toThrow('exit 1');
    expect(nodeExecution.exec).toHaveBeenLastCalledWith(
      item,
      DOCKER_ENSURE_SCRIPT,
      expect.objectContaining({ purpose: 'docker-setup', mode: 'durable', sshHost: '1.2.3.4' }),
    );

    nodeExecution.usesAgent.mockResolvedValue(true);
    await expect(service.ensureDocker(ctx)).rejects.toThrow('exit 1');
    expect(nodeExecution.exec.mock.lastCall[2]).not.toHaveProperty('sshHost');
  });

  it('needs the service and a way to its server', async () => {
    services.findByIdAndSubscriptionId.mockResolvedValueOnce(null);
    await expect(service.ensureDocker(ctx)).rejects.toThrow('needs the service');

    services.findByIdAndSubscriptionId.mockResolvedValueOnce({ ...item, serverInfoSnapshot: { publicIp: 'host' } });
    await expect(service.ensureDocker(ctx)).rejects.toThrow('needs the service public IP');

    await service.ensureDocker({ subscriptionId: 'sub-1' });
    expect(nodeExecution.exec).not.toHaveBeenCalled();
  });
});
