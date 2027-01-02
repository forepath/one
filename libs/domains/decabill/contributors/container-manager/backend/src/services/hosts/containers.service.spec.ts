import { BadRequestException } from '@nestjs/common';

import { createHostServices } from '../../testing/host-services.testing';

describe('ContainersService', () => {
  const { containers, ssh, samples, summaries, reset } = createHostServices();

  beforeEach(reset);

  it('lists containers via SSH docker commands', async () => {
    ssh.exec
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ ID: 'abcdef123456', Names: 'web', Image: 'nginx', State: 'running', Status: 'Up 1 minute' })}\n`,
        stderr: '',
      })
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ Name: 'web', CPUPerc: '1.5%', MemPerc: '10%', MemUsage: '10MiB / 100MiB', BlockIO: '1kB / 2kB', NetIO: '3kB / 4kB' })}\n`,
        stderr: '',
      });

    const result = await containers.listContainers('sub-1', 'item-1', { userId: 'user-1' });

    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].name).toBe('web');
    expect(result.containers[0].stats?.cpuPercent).toBe(1.5);
    expect(summaries.findByItemId).not.toHaveBeenCalled();
  });

  it('rejects invalid container ids for stats history', async () => {
    await expect(
      containers.getStatsHistory('sub-1', 'item-1', 'web;rm -rf /', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(ssh.exec).not.toHaveBeenCalled();
  });

  it('reads stats history from postgres without listing containers', async () => {
    const points = [
      {
        timestamp: '2026-08-17T12:00:00.000Z',
        cpuPercent: 1,
        memoryPercent: 2,
        memoryUsageBytes: 3,
        memoryLimitBytes: 4,
        blockReadBytes: 5,
        blockWriteBytes: 6,
        networkRxBytes: 7,
        networkTxBytes: 8,
      },
    ];

    samples.listLatestPoints.mockResolvedValue(points);

    const result = await containers.getStatsHistory('sub-1', 'item-1', 'abcdef123456', { userId: 'user-1' });

    expect(result).toEqual({ containerId: 'abcdef123456', points });
    expect(samples.listLatestPoints).toHaveBeenCalledWith('item-1', 'abcdef123456', 60);
    expect(ssh.exec).not.toHaveBeenCalled();
    expect(ssh.waitUntilReachable).not.toHaveBeenCalled();
  });

  it('finds the history of a full container id under the short id the collector stores', async () => {
    const fullId = 'a'.repeat(64);
    const result = await containers.getStatsHistory('sub-1', 'item-1', fullId, { userId: 'user-1' });

    expect(samples.listLatestPoints).toHaveBeenCalledWith('item-1', 'a'.repeat(12), expect.any(Number));
    expect(result.containerId).toBe(fullId);
  });

  it('collects container logs via docker logs', async () => {
    ssh.exec.mockResolvedValueOnce({
      code: 0,
      stdout: '2026-08-15T10:00:00.000000000Z hello\n2026-08-15T10:00:01.000000000Z world\n',
      stderr: '',
    });

    const result = await containers.getLogs('sub-1', 'item-1', 'abcdef123456', { userId: 'user-1', tail: 50 });

    expect(result.containerId).toBe('abcdef123456');
    expect(result.tail).toBe(50);
    expect(result.lines).toEqual(['2026-08-15T10:00:00.000000000Z hello', '2026-08-15T10:00:01.000000000Z world']);
    expect(result.truncated).toBe(false);
    expect(ssh.exec).toHaveBeenCalledWith(
      '1.2.3.4',
      22,
      'root',
      'KEY',
      'docker logs --timestamps --tail 50 abcdef123456 2>&1',
      expect.objectContaining({ subscriptionItemId: 'item-1' }),
    );
  });

  it('rejects invalid container ids for logs', async () => {
    await expect(containers.getLogs('sub-1', 'item-1', '../etc/passwd', { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
