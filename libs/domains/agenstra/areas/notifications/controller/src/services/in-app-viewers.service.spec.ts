import { InAppViewersService } from './in-app-viewers.service';

describe('InAppViewersService', () => {
  const find = jest.fn();
  const service = new InAppViewersService({ find });
  const connect = (headers = {}, auth = {}) => service.find({ headers, auth, transport: 'socket' });

  beforeEach(() => find.mockReset().mockResolvedValue(null));

  it('gives people the events of their workspaces', async () => {
    find.mockResolvedValue({ userId: 'user-1', isStaff: false, workspaceIds: ['c-1', 'c-2'] });
    await expect(connect({ authorization: 'Bearer t' })).resolves.toEqual({
      userId: 'user-1',
      scopeKey: 'instance',
      rooms: ['client:c-1', 'client:c-2'],
    });
    expect(find).toHaveBeenCalledWith({ authorization: 'Bearer t', transport: 'socket' });
  });

  it('gives staff the events of all workspaces', async () => {
    find.mockResolvedValue({ userId: 'user-1', isStaff: true, workspaceIds: [] });
    expect((await connect())?.rooms).toEqual(['staff:admins']);
  });

  it('refuses everyone without a session', async () => {
    await expect(connect({}, { Authorization: 'Bearer pat' })).resolves.toBeNull();
    expect(find).toHaveBeenCalledWith({ authorization: 'Bearer pat', transport: 'socket' });
    await connect({ authorization: ['Bearer a'] });
    expect(find).toHaveBeenLastCalledWith({ authorization: undefined, transport: 'socket' });
  });
});
