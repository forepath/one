import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import type { AntivirusFilesService } from '../services/antivirus-files.service';
import type { AntivirusService } from '../services/antivirus.service';

import { AdminAntivirusController } from './admin-antivirus.controller';

const ADMIN = { user: { id: 'admin-1', roles: [UserRole.ADMIN] } } as unknown as RequestWithUser;
const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const AS_ADMIN = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminAntivirusController', () => {
  const answer = {};
  const antivirus = {
    getOverview: jest.fn().mockResolvedValue(answer),
    getScan: jest.fn().mockResolvedValue(answer),
    startScan: jest.fn().mockResolvedValue(answer),
    cancelScan: jest.fn().mockResolvedValue(answer),
    updateSignatures: jest.fn().mockResolvedValue(answer),
    setSchedule: jest.fn().mockResolvedValue(answer),
    updateSettings: jest.fn().mockResolvedValue(answer),
    install: jest.fn().mockResolvedValue(answer),
  };
  const files = {
    runFindingAction: jest.fn().mockResolvedValue(answer),
    listQuarantine: jest.fn().mockResolvedValue(answer),
    runQuarantineAction: jest.fn().mockResolvedValue(answer),
  };
  const controller = new AdminAntivirusController(
    antivirus as unknown as AntivirusService,
    files as unknown as AntivirusFilesService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('passes every request on as an administrator, with the person who sent it', async () => {
    const body = {} as never;

    await expect(controller.getOverview('sub', 'item', ADMIN)).resolves.toBe(answer);
    await controller.getScan('sub', 'item', 'scan', ADMIN);
    await controller.startScan('sub', 'item', body, ADMIN);
    await controller.cancelScan('sub', 'item', 'scan', ADMIN);
    await controller.updateSignatures('sub', 'item', ADMIN);
    await controller.setSchedule('sub', 'item', body, ADMIN);
    await controller.updateSettings('sub', 'item', body, ADMIN);
    await controller.install('sub', 'item', ADMIN);
    await controller.listQuarantine('sub', 'item', ADMIN);

    expect(antivirus.getOverview).toHaveBeenCalledWith('sub', 'item', AS_ADMIN);
    expect(antivirus.getScan).toHaveBeenCalledWith('sub', 'item', 'scan', AS_ADMIN);
    expect(antivirus.startScan).toHaveBeenCalledWith('sub', 'item', body, AS_ADMIN);
    expect(antivirus.cancelScan).toHaveBeenCalledWith('sub', 'item', 'scan', AS_ADMIN);
    expect(antivirus.updateSignatures).toHaveBeenCalledWith('sub', 'item', AS_ADMIN);
    expect(antivirus.setSchedule).toHaveBeenCalledWith('sub', 'item', body, AS_ADMIN);
    expect(antivirus.updateSettings).toHaveBeenCalledWith('sub', 'item', body, AS_ADMIN);
    expect(antivirus.install).toHaveBeenCalledWith('sub', 'item', AS_ADMIN);
    expect(files.listQuarantine).toHaveBeenCalledWith('sub', 'item', AS_ADMIN);
  });

  it('only accepts the known actions for found files', async () => {
    await controller.runFindingAction('sub', 'item', 'scan', 'finding', 'quarantine', ADMIN);
    await controller.runQuarantineAction('sub', 'item', 'entry', 'restore', ADMIN);

    expect(files.runFindingAction).toHaveBeenCalledWith('sub', 'item', 'scan', 'finding', 'quarantine', AS_ADMIN);
    expect(files.runQuarantineAction).toHaveBeenCalledWith('sub', 'item', 'entry', 'restore', AS_ADMIN);
    await expect(controller.runFindingAction('sub', 'item', 'scan', 'finding', 'run', ADMIN)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses customers and requests without a user', async () => {
    await expect(controller.getOverview('sub', 'item', CUSTOMER)).rejects.toThrow(ForbiddenException);
    await expect(controller.install('sub', 'item')).rejects.toThrow();
    expect(antivirus.getOverview).not.toHaveBeenCalled();
    expect(antivirus.install).not.toHaveBeenCalled();
  });
});
