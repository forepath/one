import { listNoticeRooms, parseNoticeRooms, workspaceRoom } from './notice-rooms.utils';

const ID = '11111111-1111-4111-8111-111111111111';

describe('rooms of notices', () => {
  it.each([
    ['everyone of a workspace and the staff', 'workspace', 'c-1', ['client:c-1', 'staff:admins']],
    ['only the staff without a workspace', 'workspace', undefined, ['staff:admins']],
    ['only the staff', 'staff', 'c-1', ['staff:admins']],
    ['the person who started it', { initiator: 'startedBy' }, 'c-1', ['user:u-1']],
    ['the workspace when nobody started it', { initiator: 'nobody' }, 'c-1', ['client:c-1', 'staff:admins']],
  ] as const)('are for %s', (_label, audience, clientId, rooms) => {
    expect(listNoticeRooms(audience, clientId, { startedBy: 'u-1' })).toEqual(rooms);
  });

  it('name whom they mean', () => {
    expect(parseNoticeRooms([`user:${ID}`, `user:${ID}`, workspaceRoom(ID), 'staff:admins', 'user:x'])).toEqual({
      userIds: [ID],
      workspaceIds: [ID],
      staff: true,
    });
    expect(parseNoticeRooms(['other'])).toEqual({ userIds: [], workspaceIds: [], staff: false });
  });
});
