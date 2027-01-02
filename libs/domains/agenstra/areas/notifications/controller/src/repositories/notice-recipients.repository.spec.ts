import { UserRole } from '@forepath/identity/backend';
import { In, IsNull } from 'typeorm';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';

import { NoticeRecipientsRepository } from './notice-recipients.repository';

describe('NoticeRecipientsRepository', () => {
  const users = { find: jest.fn() };
  const members = { find: jest.fn() };
  const workspaces = { find: jest.fn(), findOne: jest.fn() };
  const repository = new NoticeRecipientsRepository(users as never, members as never, workspaces as never);

  beforeEach(() => {
    jest.resetAllMocks();
    users.find.mockResolvedValue([{ id: 'u-1' }]);
  });

  it('lists the members and creators of workspaces', async () => {
    members.find.mockResolvedValue([{ userId: 'u-1' }, { userId: 'u-2' }]);
    workspaces.find.mockResolvedValue([
      { id: 'c-1', userId: 'u-3' },
      { id: 'c-2', userId: null },
    ]);

    await expect(repository.listMemberIds(['c-1', 'c-2'])).resolves.toEqual(['u-1', 'u-2', 'u-3']);
    expect(members.find).toHaveBeenCalledWith({
      select: { userId: true },
      where: { clientId: In(['c-1', 'c-2']) },
    });
    expect(workspaces.find).toHaveBeenCalledWith({
      select: { id: true, userId: true },
      where: { id: In(['c-1', 'c-2']) },
    });
  });

  it('only lists accounts that are not locked', async () => {
    await expect(repository.listActiveAccountIds(['u-1', 'u-2'], { staff: true })).resolves.toEqual(['u-1']);
    expect(users.find).toHaveBeenCalledWith({
      select: { id: true },
      where: [
        { id: In(['u-1', 'u-2']), lockedAt: IsNull() },
        { role: In([UserRole.ADMIN, UserRole.MANAGER]), lockedAt: IsNull() },
      ],
      take: MAX_NOTICE_RECIPIENTS,
    });
  });

  it('never lists everyone', async () => {
    await expect(repository.listActiveAccountIds([], { staff: false })).resolves.toEqual([]);
    expect(users.find).not.toHaveBeenCalled();
  });

  it('knows the names of workspaces', async () => {
    workspaces.findOne.mockResolvedValueOnce({ id: 'c-1', name: 'Shop' }).mockResolvedValueOnce(null);
    await expect(repository.findWorkspaceName('c-1')).resolves.toBe('Shop');
    await expect(repository.findWorkspaceName('c-2')).resolves.toBeNull();
  });
});
