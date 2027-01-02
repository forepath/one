import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  ITEM,
  makeRun,
  OWNER,
  PROBE_OUTPUT,
  RUN,
  SUB,
  UpdateManagerTestServices,
} from '../testing/update-manager-services.testing';

describe('UpdateManagerService', () => {
  it('needs SSH access or a connected agent', async () => {
    const { service } = new UpdateManagerTestServices({ item: { sshPrivateKey: null } });

    await expect(service.getOverview(SUB, ITEM, { userId: OWNER })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('builds the overview from the host probe and stores the summary', async () => {
    const { service, nodeExecution, summariesRepository } = new UpdateManagerTestServices();

    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: PROBE_OUTPUT, stderr: '', transport: 'ssh' });

    const overview = await service.getOverview(SUB, ITEM, { userId: OWNER });

    expect(overview.systemManager).toBe('apt');
    expect(overview.managers[0]).toEqual(
      expect.objectContaining({ manager: 'apt', pendingCount: 1, securityCount: 1, capabilities: expect.any(Object) }),
    );
    expect(overview.automaticUpdates).toBe('security');
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('@@end'),
      expect.objectContaining({ purpose: 'update-manager', sshHost: '203.0.113.10' }),
    );
    expect(summariesRepository.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ pendingCount: 1, securityCount: 1 }),
    );
  });

  it('starts a detached run, audits it and publishes the action', async () => {
    const { service, nodeExecution, runsRepository, auditLog, publisher } = new UpdateManagerTestServices();
    const run = await service.upgrade(SUB, ITEM, { manager: 'apt', scope: 'security' }, { userId: OWNER });

    expect(run).toEqual(expect.objectContaining({ action: 'upgrade', status: 'running', initiator: 'customer' }));
    expect(runsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'upgrade', option: 'security' }),
    );
    expect(nodeExecution.exec.mock.calls[0][1]).toContain(`--unit=decabill-update-manager-${RUN}`);
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'update_manager.packages.upgrade' }));
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ moduleKey: 'update-manager', resourceId: RUN }),
      OWNER,
    );
  });

  it('audits tooling and automatic-update changes with short action names', async () => {
    const { service, auditLog } = new UpdateManagerTestServices();

    await service.setAutomaticUpdates(SUB, ITEM, 'off', { userId: OWNER });
    await service.installTooling(SUB, ITEM, { asAdmin: true, actorUserId: 'admin-1' });

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'update_manager.automatic_updates.set' }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'update_manager.tooling.install',
        context: expect.objectContaining({ actorUserId: 'admin-1', asAdmin: true }),
      }),
    );
  });

  it('refuses a second task while one runs', async () => {
    const { service, runsRepository } = new UpdateManagerTestServices({ running: makeRun() });

    await expect(service.refresh(SUB, ITEM, undefined, { userId: OWNER })).rejects.toBeInstanceOf(ConflictException);
    expect(runsRepository.create).not.toHaveBeenCalled();
  });

  it('schedules a reboot and records it', async () => {
    const { service, nodeExecution, runsRepository } = new UpdateManagerTestServices();

    nodeExecution.exec.mockResolvedValueOnce({ code: 0, stdout: 'REBOOT_SCHEDULED\n', stderr: '', transport: 'ssh' });

    await expect(service.reboot(SUB, ITEM, { userId: OWNER })).resolves.toEqual({ scheduledAt: expect.any(String) });
    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(RUN, expect.objectContaining({ status: 'completed' }));
  });

  it('refuses the reboot while a network change is pending', async () => {
    const { service, nodeExecution, runsRepository } = new UpdateManagerTestServices();

    nodeExecution.exec.mockResolvedValueOnce({
      code: 4,
      stdout: 'NETWORK_CHANGE_PENDING\n',
      stderr: '',
      transport: 'ssh',
    });

    await expect(service.reboot(SUB, ITEM, { userId: OWNER })).rejects.toThrow('network change');
    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(RUN, expect.objectContaining({ status: 'failed' }));
    expect(nodeExecution.exec.mock.calls[0][1]).toContain('/etc/decabill/network/pending/*.pending');
  });
});
