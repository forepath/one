import { ConflictException } from '@nestjs/common';

import { AntivirusTestServices, SCAN_ID } from '../testing/antivirus-services.testing';

describe('AntivirusService', () => {
  const { auditLog, host, publisher, reset, scansRepository, service, setup } = new AntivirusTestServices();

  beforeEach(reset);

  it('starts a manual scan as a detached run and audits it', async () => {
    host.run.mockResolvedValue({ code: 0, stdout: 'DECABILL_RUN_STARTED\n', transport: 'agent' });

    const scan = await service.startScan(
      'sub-1',
      'item-1',
      { target: 'paths', paths: ['/srv//www/', '/srv/www'] },
      { userId: 'user-1' },
    );

    expect(scan).toEqual(expect.objectContaining({ kind: 'manual', status: 'running', paths: ['/srv/www'] }));
    expect(host.run.mock.calls[0][1]).toContain(`--unit=decabill-antivirus-${scan.id}`);
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'antivirus.scan.start' }));
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ action: 'start', resourceType: 'scan', moduleKey: 'antivirus' }),
      'user-1',
    );
  });

  it('allows one running scan per service, also when two starts race', async () => {
    scansRepository.listRunningByItem.mockResolvedValue([{ id: SCAN_ID }]);

    await expect(service.startScan('sub-1', 'item-1', { target: 'full' }, { userId: 'user-1' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(scansRepository.create).not.toHaveBeenCalled();

    // The pre-check passed, but the partial unique index rejects the second running row.
    scansRepository.listRunningByItem.mockResolvedValue([]);
    scansRepository.create.mockResolvedValue(null);
    await expect(service.startScan('sub-1', 'item-1', { target: 'full' }, { userId: 'user-1' })).rejects.toThrow(
      'A scan is already running on this service',
    );
    expect(host.run).not.toHaveBeenCalled();
  });

  it('fails the row when the host does not start the scan', async () => {
    host.run.mockResolvedValue({ code: 1, stdout: '', transport: 'ssh' });

    await expect(service.startScan('sub-1', 'item-1', { target: 'full' }, { userId: 'user-1' })).rejects.toThrow(
      'The scan could not be started on the server',
    );
    expect(scansRepository.markFailed).toHaveBeenCalled();
  });

  it('cancels atomically after stopping the scan on the server', async () => {
    scansRepository.findById.mockResolvedValue({ id: SCAN_ID, kind: 'manual', status: 'running', findings: [] });
    host.run.mockResolvedValue({ code: 0, stdout: 'SCAN_CANCELED', transport: 'ssh' });

    await service.cancelScan('sub-1', 'item-1', SCAN_ID, { userId: 'user-1' });

    expect(scansRepository.claimResult).toHaveBeenCalledWith(SCAN_ID, expect.objectContaining({ status: 'canceled' }));
  });

  it('starts the install with the scanner mode of the live catalog add-on (not the order snapshot)', async () => {
    setup.startInstall.mockReturnValue(true);

    await expect(service.install('sub-1', 'item-1', { asAdmin: true, actorUserId: 'admin-1' })).resolves.toEqual({
      started: true,
    });
    expect(setup.startInstall).toHaveBeenCalledWith(
      { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' },
      'on-demand',
      expect.any(Function),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ context: expect.objectContaining({ actorUserId: 'admin-1', asAdmin: true }) }),
    );
  });

  it('prunes old scans tenant-wide', async () => {
    await service.pruneTenant();

    expect(scansRepository.deleteAllOlderThan).toHaveBeenCalledWith(expect.any(Date));
  });
});
