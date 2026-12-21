import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { AntivirusScanAlreadyRunningError } from '../repositories/antivirus-scans.repository';

import {
  antivirusFindingId,
  AntivirusService,
  normalizeAntivirusScanPaths,
  resolveAntivirusScanStatus,
  resolveAntivirusScannerModeSetting,
} from './antivirus.service';

const SCAN_ID = '3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
const OTHER_SCAN = '4f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
const ENTRY_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const b64 = (value: string) => Buffer.from(value, 'utf-8').toString('base64');
const now = () => Math.floor(Date.now() / 1000);

function statusOutput(scans: string[] = []): string {
  return [
    '@@status',
    'installed=1',
    `engine=${b64('ClamAV 1.0.7/1/x')}`,
    'quarantine=0',
    '@@scans',
    ...scans,
    '@@end',
  ].join('\n');
}

describe('AntivirusService', () => {
  const subscriptionsRepository = { findByIdOrThrow: jest.fn() };
  const subscriptionItemsRepository = { findByIdAndSubscriptionId: jest.fn() };
  const subscriptionAddonsRepository = { findActiveBySubscriptionId: jest.fn() };
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const addonModuleRegistry = { has: jest.fn() };
  const publisher = { publish: jest.fn() };
  const emailPublisher = { publishAntivirusThreatDetected: jest.fn().mockResolvedValue(undefined) };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const scansRepository = {
    create: jest.fn(),
    findById: jest.fn(),
    findAnyById: jest.fn(),
    listByItem: jest.fn(),
    hasOpenFindings: jest.fn().mockResolvedValue(false),
    findRunningByItem: jest.fn(),
    claimNotification: jest.fn(),
    claimResult: jest.fn(),
    saveFindings: jest.fn(),
    updateFinding: jest.fn(),
    markFailed: jest.fn(),
    deleteAllOlderThan: jest.fn(),
  };
  const summariesRepository = { upsert: jest.fn(), recordScanResult: jest.fn(), findByItemId: jest.fn() };
  const host = {
    run: jest.fn(),
    assertReachable: jest.fn().mockResolvedValue(undefined),
    canReach: jest.fn().mockResolvedValue(true),
  };
  const setup = { runningTask: jest.fn(), startInstall: jest.fn() };
  const notify = Object.assign(jest.fn(), { resolve: jest.fn() });
  const sink = {
    forModule: jest.fn(() => notify),
    resolveServiceCondition: jest.fn().mockResolvedValue(1),
    signalStateChange: jest.fn(),
  };
  const service = new AntivirusService(
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    subscriptionAddonsRepository as never,
    servicePlansRepository as never,
    addonModuleRegistry as never,
    publisher as never,
    emailPublisher as never,
    auditLog as never,
    scansRepository as never,
    summariesRepository as never,
    host as never,
    setup as never,
    sink as never,
  );
  const item = {
    id: 'item-1',
    subscriptionId: 'sub-1',
    hostname: 'web-1.example.com',
    sshPrivateKey: 'KEY',
    providerReference: 'srv-1',
    provisioningStatus: 'active',
    serverInfoSnapshot: { publicIp: '1.2.3.4' },
    suspendedAt: null as Date | null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    addonModuleRegistry.has.mockReturnValue(true);
    item.suspendedAt = null;
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'active',
      number: 'SUB-1',
    });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', name: 'Plan' });
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      {
        status: 'active',
        // Order-time snapshot: never read for admin settings (the live catalog default below is).
        configSnapshot: { ANTIVIRUS_SCANNER_MODE: 'daemon' },
        addon: {
          id: 'addon-1',
          key: 'antivirus',
          moduleKey: 'antivirus',
          implementationType: 'module',
          name: 'Antivirus',
          configDefaultValues: { ANTIVIRUS_SCANNER_MODE: 'on-demand' },
        },
      },
    ]);
    subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue(item);
    scansRepository.create.mockImplementation(async (input) => ({ ...input }));
    scansRepository.findRunningByItem.mockResolvedValue([]);
    scansRepository.listByItem.mockResolvedValue([]);
    scansRepository.hasOpenFindings.mockResolvedValue(false);
    scansRepository.claimNotification.mockResolvedValue(true);
    scansRepository.claimResult.mockResolvedValue(true);
    scansRepository.saveFindings.mockResolvedValue(undefined);
    scansRepository.updateFinding.mockResolvedValue(true);
    scansRepository.markFailed.mockResolvedValue(undefined);
    setup.runningTask.mockReturnValue(null);
  });

  describe('access', () => {
    it('hides services of other users and services without the add-on', async () => {
      await expect(service.getOverview('sub-1', 'item-1', { userId: 'someone-else' })).rejects.toBeInstanceOf(
        NotFoundException,
      );

      subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);
      await expect(service.getOverview('sub-1', 'item-1', { userId: 'user-1' })).rejects.toThrow(
        'Antivirus is not enabled for this service',
      );
      expect(host.run).not.toHaveBeenCalled();
    });

    it('closes suspended services to customers but not to admins', async () => {
      item.suspendedAt = new Date();
      host.run.mockResolvedValue({ code: 0, stdout: statusOutput(), transport: 'ssh' });

      await expect(service.getOverview('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.getOverview('sub-1', 'item-1', { asAdmin: true })).resolves.toEqual(
        expect.objectContaining({ status: expect.objectContaining({ installed: true }) }),
      );
    });
  });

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

  describe('scans', () => {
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
      scansRepository.findRunningByItem.mockResolvedValue([{ id: SCAN_ID }]);

      await expect(
        service.startScan('sub-1', 'item-1', { target: 'full' }, { userId: 'user-1' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(scansRepository.create).not.toHaveBeenCalled();

      // The pre-check passed, but the partial unique index rejects the second running row.
      scansRepository.findRunningByItem.mockResolvedValue([]);
      scansRepository.create.mockRejectedValue(new AntivirusScanAlreadyRunningError());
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
      );
      expect(emailPublisher.publishAntivirusThreatDetected).toHaveBeenCalledWith(expect.anything(), 'Plan', {
        serviceName: 'web-1.example.com',
        threatCount: 1,
      });

      // A concurrent reader (collect job) lost the claim: no findings read, nothing published twice.
      jest.clearAllMocks();
      scansRepository.claimResult.mockResolvedValue(false);
      await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });
      expect(scansRepository.saveFindings).not.toHaveBeenCalled();
      expect(publisher.publish).not.toHaveBeenCalled();
      expect(emailPublisher.publishAntivirusThreatDetected).not.toHaveBeenCalled();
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
      expect(scansRepository.claimResult).toHaveBeenCalledWith(
        SCAN_ID,
        expect.objectContaining({ scannedFiles: null }),
      );
    });

    it('gives deterministic finding ids', () => {
      const id = antivirusFindingId(SCAN_ID, 3, '/srv/x');

      expect(id).toBe(antivirusFindingId(SCAN_ID, 3, '/srv/x'));
      expect(id).not.toBe(antivirusFindingId(SCAN_ID, 4, '/srv/x'));
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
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

      scansRepository.create.mockRejectedValue(new AntivirusScanAlreadyRunningError());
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

      scansRepository.findRunningByItem.mockResolvedValue([stale]);
      host.run.mockImplementation(async (_item, script: string) =>
        script.includes('@@status')
          ? { code: 0, stdout: statusOutput(), transport: 'ssh' }
          : { code: 3, stdout: '', transport: 'ssh' },
      );

      await service.getOverview('sub-1', 'item-1', { userId: 'user-1' });

      expect(scansRepository.claimResult).toHaveBeenCalledWith(SCAN_ID, expect.objectContaining({ status: 'failed' }));
      expect(publisher.publish).toHaveBeenCalledWith('antivirus_scan.failed', expect.anything(), 'user-1');
    });

    it('cancels atomically after stopping the scan on the server', async () => {
      scansRepository.findById.mockResolvedValue({ id: SCAN_ID, kind: 'manual', status: 'running', findings: [] });
      host.run.mockResolvedValue({ code: 0, stdout: 'SCAN_CANCELED', transport: 'ssh' });

      await service.cancelScan('sub-1', 'item-1', SCAN_ID, { userId: 'user-1' });

      expect(scansRepository.claimResult).toHaveBeenCalledWith(
        SCAN_ID,
        expect.objectContaining({ status: 'canceled' }),
      );
    });
  });

  describe('findings and quarantine', () => {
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

      await service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'quarantine', { userId: 'user-1' });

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
      await service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'quarantine', { userId: 'user-1' });
      expect(sink.resolveServiceCondition).not.toHaveBeenCalled();

      scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [finding()] });
      scansRepository.hasOpenFindings.mockResolvedValueOnce(false);
      await service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' });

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
          service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
        ).rejects.toThrow('symbolic link');
      }

      scansRepository.findById.mockResolvedValue({
        id: SCAN_ID,
        status: 'completed',
        findings: [finding({ state: 'missing' })],
      });
      await expect(
        service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
      ).rejects.toThrow('The finding was already handled');
      expect(host.run).not.toHaveBeenCalled();
    });

    it('maps host refusals to readable errors and marks gone files', async () => {
      scansRepository.findById.mockResolvedValue({ id: SCAN_ID, status: 'completed', findings: [finding()] });

      host.run.mockResolvedValue({ code: 3, stdout: '@@missing', transport: 'ssh' });
      await expect(
        service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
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
          service.handleFinding('sub-1', 'item-1', SCAN_ID, 'f-1', 'delete', { userId: 'user-1' }),
        ).rejects.toThrow(message);
      }
    });

    it('maps restore conflicts to readable errors', async () => {
      host.run.mockResolvedValue({ code: 4, stdout: '@@exists', transport: 'ssh' });
      await expect(
        service.handleQuarantineEntry('sub-1', 'item-1', ENTRY_ID, 'restore', { userId: 'user-1' }),
      ).rejects.toThrow('A file already exists at the original path');

      host.run.mockResolvedValue({ code: 9, stdout: '@@protected', transport: 'ssh' });
      await expect(
        service.handleQuarantineEntry('sub-1', 'item-1', ENTRY_ID, 'restore', { userId: 'user-1' }),
      ).rejects.toThrow('system folders');

      await expect(
        service.handleQuarantineEntry('sub-1', 'item-1', 'x;reboot', 'restore', { userId: 'user-1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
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

  describe('helpers', () => {
    it('normalizes scan paths', () => {
      expect(normalizeAntivirusScanPaths(['/srv/', '/srv', '//home//a'])).toEqual(['/srv', '/home/a']);
      expect(normalizeAntivirusScanPaths(['/srv', '/'])).toEqual([]);
      expect(() => normalizeAntivirusScanPaths(['/srv/../etc'])).toThrow(BadRequestException);
      expect(() => normalizeAntivirusScanPaths(['relative'])).toThrow(BadRequestException);
      expect(() => normalizeAntivirusScanPaths(['/a;reboot'])).toThrow(BadRequestException);
      expect(() => normalizeAntivirusScanPaths(Array.from({ length: 17 }, (_, i) => `/p${i}`))).toThrow(
        BadRequestException,
      );
    });

    it('resolves scan results from exit codes', () => {
      expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 1, infectedFiles: 1 })).toEqual({
        status: 'completed',
        warnings: false,
      });
      expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 2, infectedFiles: 0 })).toEqual({
        status: 'completed',
        warnings: true,
      });
      expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 2, infectedFiles: null }).status).toBe('failed');
      expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 75, infectedFiles: null }).status).toBe('failed');
      expect(resolveAntivirusScanStatus({ state: 'exited', exitCode: 143, infectedFiles: null }).status).toBe(
        'canceled',
      );
      expect(resolveAntivirusScanStatus({ state: 'lost', exitCode: null, infectedFiles: null }).status).toBe('failed');
    });

    it('resolves the scanner mode from catalog defaults only', () => {
      expect(resolveAntivirusScannerModeSetting({ ANTIVIRUS_SCANNER_MODE: 'Daemon' })).toBe('daemon');
      expect(resolveAntivirusScannerModeSetting({ ANTIVIRUS_SCANNER_MODE: 'on-demand' })).toBe('on-demand');
      expect(resolveAntivirusScannerModeSetting({ ANTIVIRUS_SCANNER_MODE: 'bogus' })).toBe('auto');
      expect(resolveAntivirusScannerModeSetting(undefined)).toBe('auto');
    });
  });
});
