import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';

import { InAppRecipientsService } from './in-app-recipients.service';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const C1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const C2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('InAppRecipientsService', () => {
  const listMemberIds = jest.fn();
  const listActiveAccountIds = jest.fn();
  const service = new InAppRecipientsService({ listMemberIds, listActiveAccountIds } as never);

  beforeEach(() => {
    listMemberIds.mockReset().mockResolvedValue([]);
    listActiveAccountIds.mockReset().mockImplementation(async (ids: string[]) => ids);
  });

  it('finds users by their own room', async () => {
    listActiveAccountIds.mockResolvedValue([U1]);
    await expect(service.resolveUserIds(INSTANCE_SCOPE_KEY, [`user:${U1}`, `user:${U2}`])).resolves.toEqual([U1]);
    expect(listMemberIds).not.toHaveBeenCalled();
    expect(listActiveAccountIds).toHaveBeenCalledWith([U1, U2], { staff: false });
  });

  it('finds everyone of the workspaces once', async () => {
    listMemberIds.mockResolvedValue([U1, U2, U1]);
    await expect(service.resolveUserIds(INSTANCE_SCOPE_KEY, [`client:${C1}`, `client:${C2}`])).resolves.toEqual([
      U1,
      U2,
    ]);
    expect(listMemberIds).toHaveBeenCalledWith([C1, C2]);
  });

  it('adds the staff, each of them once', async () => {
    listMemberIds.mockResolvedValue([U1]);
    listActiveAccountIds.mockResolvedValue([U1, U2, U1]);
    await expect(service.resolveUserIds(INSTANCE_SCOPE_KEY, [`client:${C1}`, 'staff:admins'])).resolves.toEqual([
      U1,
      U2,
    ]);
    expect(listActiveAccountIds).toHaveBeenCalledWith([U1], { staff: true });
  });

  it('ignores other scopes, unknown rooms and wrong ids without a query', async () => {
    const rooms = ['user:not-a-uuid', "client:1' OR 1=1", 'profile:abc', 'staff:other'];

    await expect(service.resolveUserIds('tenant-x', [`user:${U1}`])).resolves.toEqual([]);
    await expect(service.resolveUserIds(INSTANCE_SCOPE_KEY, rooms)).resolves.toEqual([]);
    expect(listMemberIds).not.toHaveBeenCalled();
    expect(listActiveAccountIds).not.toHaveBeenCalled();
  });

  it('limits the number of recipients', async () => {
    listActiveAccountIds.mockResolvedValue(
      Array.from({ length: MAX_NOTICE_RECIPIENTS + 10 }, (_, index) => `${index}`),
    );
    await expect(service.resolveUserIds(INSTANCE_SCOPE_KEY, ['staff:admins'])).resolves.toHaveLength(
      MAX_NOTICE_RECIPIENTS,
    );
  });
});
