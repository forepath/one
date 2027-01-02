import { ITEM, OWNER, PROBE_OUTPUT, SUB, UpdateManagerTestServices } from '../testing/update-manager-services.testing';

describe('UpdateManagerStatusService', () => {
  it('resolves state notices when the summary is back to normal and refreshes the to-dos on changes', async () => {
    const { service, nodeExecution, summariesRepository, notify, sink } = new UpdateManagerTestServices();
    const cleanProbe = PROBE_OUTPUT.replace('openssl/noble-security 3.0.2 amd64 [upgradable from: 3.0.1]\n', '');

    summariesRepository.findByItemId.mockResolvedValue({ securityCount: 2, rebootRequired: true });
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: cleanProbe, stderr: '', transport: 'ssh' });
    await service.getOverview(SUB, ITEM, { userId: OWNER });

    expect(sink.forModule).toHaveBeenCalledWith('update-manager', { subscriptionId: SUB, itemId: ITEM });
    expect(notify).not.toHaveBeenCalled();
    expect(notify.resolve.mock.calls.map(([resolution]) => resolution.code)).toEqual([
      'update_manager.security_updates_pending',
      'update_manager.reboot_required',
    ]);
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);

    // Unchanged state: no resolution and no action center refresh.
    sink.signalStateChange.mockClear();
    notify.resolve.mockClear();
    summariesRepository.findByItemId.mockResolvedValue({ securityCount: 0, rebootRequired: false });
    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: cleanProbe, stderr: '', transport: 'ssh' });
    await service.getOverview(SUB, ITEM, { userId: OWNER });

    expect(notify.resolve).not.toHaveBeenCalled();
    expect(sink.signalStateChange).not.toHaveBeenCalled();
  });

  it('reports a server whose state cannot be read', async () => {
    const { item, nodeExecution, status, summariesRepository } = new UpdateManagerTestServices();

    nodeExecution.exec.mockResolvedValue({ code: 0, stdout: '@@os', stderr: '', transport: 'ssh' });
    await expect(status.checkItem(item as never, 90)).rejects.toThrow(
      'The package state of the server could not be read',
    );
    expect(summariesRepository.upsert).not.toHaveBeenCalled();
  });

  it('removes old task files with the regular check', async () => {
    const { item, nodeExecution, status, summariesRepository } = new UpdateManagerTestServices();

    nodeExecution.exec.mockResolvedValue({ code: 0, stdout: PROBE_OUTPUT, stderr: '', transport: 'ssh' });
    await status.checkItem(item as never, 30);

    expect(nodeExecution.exec.mock.calls[0][1]).toContain('-mtime +30');
    expect(summariesRepository.upsert).toHaveBeenCalledWith(expect.objectContaining({ securityCount: 1 }));
  });
});
