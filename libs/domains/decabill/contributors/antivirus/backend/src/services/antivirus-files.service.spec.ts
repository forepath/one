import { BadRequestException } from '@nestjs/common';

import { AntivirusTestServices, ENTRY_ID, SCAN_ID } from '../testing/antivirus-services.testing';

describe('AntivirusFilesService', () => {
  const { auditLog, files, host, reset, scansRepository, sink } = new AntivirusTestServices();

  beforeEach(reset);

  const finding = (overrides: Record<string, unknown> = {}) => ({
    id: 'f-1',
    path: '/srv/x.php',
    signature: 'Sig-1',
    state: 'detected',
    identity: '2049:77',
    ...overrides,
  });

  it('quarantines a finding with its identity and updates only that finding', async () => {
    scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [finding()] });
    host.run.mockResolvedValue({ code: 0, stdout: '@@quarantined', transport: 'ssh' });

    await files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'quarantine', { userId: 'user-1' });

    expect(host.run.mock.calls[0][1]).not.toContain('/srv/x.php');
    expect(host.run.mock.calls[0][1]).toContain("'2049:77'");
    expect(scansRepository.updateFinding).toHaveBeenCalledWith(
      SCAN_ID,
      0,
      expect.objectContaining({ id: 'f-1', state: 'quarantined', quarantineId: expect.any(String) }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'antivirus.finding.quarantine' }));
  });

  it('resolves the threat condition once no open findings remain', async () => {
    scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [finding()] });
    host.run.mockResolvedValue({ code: 0, stdout: '@@quarantined', transport: 'ssh' });
    // Another finding is still open: nothing is resolved.
    scansRepository.hasOpenFindings.mockResolvedValueOnce(true);
    await files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'quarantine', { userId: 'user-1' });
    expect(sink.resolveServiceCondition).not.toHaveBeenCalled();

    scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [finding()] });
    scansRepository.hasOpenFindings.mockResolvedValueOnce(false);
    await files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' });

    expect(sink.resolveServiceCondition).toHaveBeenCalledWith('antivirus', 'antivirus_threat:item-1', {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      recoveryCode: 'antivirus.threats.resolved',
      recovery: { defaultMessage: expect.objectContaining({ en: 'No open threats remain on this server.' }) },
    });
    expect(sink.signalStateChange).toHaveBeenCalled();
  });

  it('refuses findings without identity, with control characters or already handled', async () => {
    for (const candidate of [finding({ identity: null }), finding({ path: '/srv/a\nb' })]) {
      scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [candidate] });
      await expect(
        files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
      ).rejects.toThrow('symbolic link');
    }

    scansRepository.findById.mockResolvedValue({
      id: SCAN_ID,
      status: 'completed',
      findings: [finding({ state: 'missing' })],
    });
    await expect(
      files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
    ).rejects.toThrow('The finding was already handled');
    expect(host.run).not.toHaveBeenCalled();
  });

  it('maps host refusals to readable errors and marks gone files', async () => {
    scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [finding()] });

    host.run.mockResolvedValue({ code: 3, stdout: '@@missing', transport: 'ssh' });
    await expect(
      files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
    ).rejects.toThrow('The file no longer exists on the server');
    expect(scansRepository.updateFinding).toHaveBeenCalledWith(
      SCAN_ID,
      0,
      expect.objectContaining({ state: 'missing' }),
    );

    for (const [code, message] of [
      [6, 'symbolic link'],
      [7, 'changed since the scan'],
      [8, 'no longer reports'],
      [9, 'system folders'],
    ] as const) {
      host.run.mockResolvedValue({ code, stdout: '', transport: 'ssh' });
      await expect(
        files.runFindingAction('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
      ).rejects.toThrow(message);
    }
  });

  it('maps restore conflicts to readable errors', async () => {
    host.run.mockResolvedValue({ code: 4, stdout: '@@exists', transport: 'ssh' });
    await expect(
      files.runQuarantineAction('sub-1', 'item-1', ENTRY_ID, 'restore', { userId: 'user-1' }),
    ).rejects.toThrow('A file already exists at the original path');

    host.run.mockResolvedValue({ code: 9, stdout: '@@protected', transport: 'ssh' });
    await expect(
      files.runQuarantineAction('sub-1', 'item-1', ENTRY_ID, 'restore', { userId: 'user-1' }),
    ).rejects.toThrow('system folders');

    await expect(
      files.runQuarantineAction('sub-1', 'item-1', 'x;reboot', 'restore', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
