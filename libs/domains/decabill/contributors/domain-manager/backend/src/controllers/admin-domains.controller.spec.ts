import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import { AdminDomainsController } from './admin-domains.controller';

const ADMIN = { user: { id: 'admin-1', roles: [UserRole.ADMIN] } } as unknown as RequestWithUser;
const CUSTOMER = { user: { id: 'u1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminDomainsController', () => {
  const domains = {
    list: jest.fn(),
    get: jest.fn(),
    listOperations: jest.fn(),
    getOfSubscription: jest.fn(),
    refresh: jest.fn(),
  };
  const changes = {
    setNameservers: jest.fn(),
    setLock: jest.fn(),
    setPrivacy: jest.fn(),
    setDnssec: jest.fn(),
    setContacts: jest.fn(),
    renew: jest.fn(),
    retry: jest.fn(),
    resendVerification: jest.fn(),
  };
  const views = { withOwnerEmails: jest.fn(async (rows: object[]) => rows) };
  const contacts = { list: jest.fn(async () => [{ id: 'c1' }]) };
  const controller = new AdminDomainsController(domains as never, changes as never, views as never, contacts as never);
  const dto = { enabled: false } as never;

  beforeEach(() => jest.clearAllMocks());

  it('works with the domains of all customers', async () => {
    await controller.list(dto, ADMIN);
    expect(domains.list).toHaveBeenCalledWith(ACTOR, dto);

    for (const name of ['get', 'listOperations', 'getOfSubscription', 'refresh'] as const) {
      await controller[name]('id', ADMIN);
      expect(domains[name]).toHaveBeenCalledWith(ACTOR, 'id');
    }

    for (const name of ['setNameservers', 'setDnssec', 'setContacts', 'retry'] as const) {
      await controller[name]('id', dto, ADMIN);
      expect(changes[name]).toHaveBeenCalledWith(ACTOR, 'id', dto);
    }

    for (const name of ['setLock', 'setPrivacy'] as const) {
      await controller[name]('id', dto, ADMIN);
      expect(changes[name]).toHaveBeenCalledWith(ACTOR, 'id', false);
    }

    for (const name of ['renew', 'resendVerification'] as const) {
      await controller[name]('id', ADMIN);
      expect(changes[name]).toHaveBeenCalledWith(ACTOR, 'id');
    }
  });

  it('shows whose contacts these are', async () => {
    await expect(controller.listContacts(ADMIN)).resolves.toEqual([{ id: 'c1' }]);
    expect(contacts.list).toHaveBeenCalledWith();
    expect(views.withOwnerEmails).toHaveBeenCalledWith([{ id: 'c1' }]);
  });

  it('refuses customers', async () => {
    await expect(controller.get('id', CUSTOMER)).rejects.toThrow(ForbiddenException);
    await expect(controller.listContacts(CUSTOMER)).rejects.toThrow(ForbiddenException);
    expect(domains.get).not.toHaveBeenCalled();
  });
});
