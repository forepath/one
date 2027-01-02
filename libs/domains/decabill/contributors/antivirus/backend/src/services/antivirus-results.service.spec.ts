import {
  AntivirusTestServices,
  OTHER_SCAN,
  SCAN_ID,
  b64,
  now,
  statusOutput,
} from '../testing/antivirus-services.testing';
import { antivirusFindingId } from '../utils/antivirus-scans.utils';

describe('AntivirusResultsService', () => {
  const { host, notify, publisher, reset, scansRepository, service, sink, summariesRepository } =
    new AntivirusTestServices();

  beforeEach(reset);

  it('returns the overview, persists the summary and reports a missing installation without failing', async () => {
    host.run.mockResolvedValue({
      code: 0,
      stdout: statusOutput().replace('installed=1', 'installed=0'),
      transport: 'ssh',
    });

    const overview = await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

    expect(overview.status.installed).toBe(false);
    expect(summariesRepository.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item-1', installed: false }),
    );
  });

  it('resolves the scanner notice when the resident scanner runs again and stores the daemon mode', async () => {
    summariesRepository.findByItemId.mockResolvedValue({
      installed: true,
      daemonActive: false,
      daemonExpected: true,
      signaturesUpdatedAt: null,
      lastCollectedAt: new Date(),
    });
    host.run.mockResolvedValue({
      code: 0,
      stdout: statusOutput().replace('quarantine=0', 'quarantine=0\nclamd_active=1\nscanner_mode=daemon'),
      transport: 'ssh',
    });

    await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

    expect(summariesRepository.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ daemonActive: true, daemonExpected: true }),
    );
    expect(notify).not.toHaveBeenCalled();
    expect(notify.resolve).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'antivirus.daemon_inactive', recovery: expect.any(Object) }),
    );
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);
  });

  it('turns an unreadable status into a generic conflict', async () => {
    host.run.mockResolvedValue({ code: 255, stdout: '', stderr: 'secret details', transport: 'ssh' });

    await expect(service.getOverview('sub-1', 'item-1', { userId: 'user-1' })).rejects.toThrow(
      'Antivirus status is not available',
    );
  });

  it('finalizes finished host scans once: atomic claim, findings, webhooks and the threat email', async () => {
    const running = {
      id: SCAN_ID,
      kind: 'manual',
      status: 'running',
      startedAt: new Date(),
      findings: [],
      paths: [],
    };

    scansRepository.findById.mockResolvedValue(running);
    host.run.mockImplementation(async (_item, script: string) =>
      script.includes('@@status')
        ? { code: 0, stdout: statusOutput([`scan ${SCAN_ID} manual ${now()} exited 1 1 10`]), transport: 'ssh' }
        : {
            code: 0,
            stdout: `f ${b64('/srv/x.php: Php.Webshell-1 FOUND')} - 2049:77\n@@count 1\n`,
            transport: 'ssh',
          },
    );

    await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

    expect(scansRepository.claimResult).toHaveBeenCalledWith(
      SCAN_ID,
      expect.objectContaining({ status: 'completed', infectedFiles: 1, scannedFiles: 10 }),
    );
    expect(scansRepository.saveFindings).toHaveBeenCalledWith(SCAN_ID, {
      findings: [
        {
          id: antivirusFindingId(SCAN_ID, 0, '/srv/x.php'),
          path: '/srv/x.php',
          signature: 'Php.Webshell-1',
          state: 'detected',
          quarantineId: null,
          handledAt: null,
          identity: '2049:77',
        },
      ],
      findingsTruncated: false,
      rejectedRecords: 0,
      infectedFiles: 1,
    });
    expect(publisher.publish).toHaveBeenCalledWith(
      'antivirus_scan.completed',
      expect.objectContaining({ scanId: SCAN_ID, infectedFiles: 1 }),
      'user-1',
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'antivirus_threat.detected',
      expect.not.objectContaining({ path: expect.anything() }),
      'user-1',
      expect.objectContaining({
        planName: 'Plan',
        context: { serviceName: 'web-1.example.com', threatCount: '1' },
      }),
    );

    // A concurrent reader (collect job) lost the claim: no findings read, nothing published twice.
    jest.clearAllMocks();
    scansRepository.claimResult.mockResolvedValue(false);
    await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });
    expect(scansRepository.saveFindings).not.toHaveBeenCalled();
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('counts rejected records apart from truncation', async () => {
    scansRepository.findById.mockResolvedValue({ id: SCAN_ID, kind: 'manual', status: 'running', findings: [] });
    host.run.mockImplementation(async (_item, script: string) =>
      script.includes('@@status')
        ? { code: 0, stdout: statusOutput([`scan ${SCAN_ID} manual ${now()} exited 1 2 -`]), transport: 'ssh' }
        : {
            code: 0,
            stdout: [
              `f ${b64('/srv/x: Sig-1 FOUND')} - 1:2`,
              `f ${b64('/etc/passwd: Eicar FOUND')} ${b64('/home/u/x')} 3:4`,
              '@@count 2',
            ].join('\n'),
            transport: 'ssh',
          },
    );

    await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

    expect(scansRepository.saveFindings).toHaveBeenCalledWith(
      SCAN_ID,
      expect.objectContaining({ findingsTruncated: false, rejectedRecords: 1, infectedFiles: 2 }),
    );
    // clamdscan prints no file count: it stays unknown (null), no error.
    expect(scansRepository.claimResult).toHaveBeenCalledWith(SCAN_ID, expect.objectContaining({ scannedFiles: null }));
  });

  it('adopts scheduled scans the host ran on its own, unless another scan runs', async () => {
    scansRepository.findById.mockResolvedValue(null);
    scansRepository.findAnyById.mockResolvedValue(null);
    host.run.mockImplementation(async (_item, script: string) =>
      script.includes('@@status')
        ? { code: 0, stdout: statusOutput([`scan ${OTHER_SCAN} scheduled ${now()} running - - -`]), transport: 'ssh' }
        : { code: 0, stdout: '', transport: 'ssh' },
    );

    await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

    expect(scansRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: OTHER_SCAN, kind: 'scheduled', status: 'running' }),
    );

    scansRepository.create.mockResolvedValue(null);
    await expect(service.getOverview('sub-1', 'item-1', { userId: 'user-1' })).resolves.toBeDefined();
  });

  it('fails running scans the host no longer knows after a grace period', async () => {
    const stale = {
      id: SCAN_ID,
      kind: 'manual',
      status: 'running',
      startedAt: new Date(Date.now() - 3_600_000),
      findings: [],
    };

    scansRepository.listRunningByItem.mockResolvedValue([stale]);
    host.run.mockImplementation(async (_item, script: string) =>
      script.includes('@@status')
        ? { code: 0, stdout: statusOutput(), transport: 'ssh' }
        : { code: 3, stdout: '', transport: 'ssh' },
    );

    await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

    expect(scansRepository.claimResult).toHaveBeenCalledWith(SCAN_ID, expect.objectContaining({ status: 'failed' }));
    expect(publisher.publish).toHaveBeenCalledWith('antivirus_scan.failed', expect.anything(), 'user-1');
  });
});
