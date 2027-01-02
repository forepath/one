import { InAppViewersService } from './in-app-viewers.service';

const CONNECTION = {
  headers: { authorization: 'Bearer t', 'x-tenant': 'default' },
  auth: {},
  transport: {},
};

describe('InAppViewersService', () => {
  const sessions = { find: jest.fn() };
  const directory = { findProfile: jest.fn() };
  const preferences = { getForUser: jest.fn() };
  const service = new InAppViewersService(sessions, directory as never, preferences as never);

  beforeEach(() => {
    jest.resetAllMocks();
    directory.findProfile.mockResolvedValue(null);
    preferences.getForUser.mockResolvedValue({ customerEvents: true });
  });

  it('gives customers the messages of their profile', async () => {
    sessions.find.mockResolvedValue({ userId: 'u-1', isStaff: false });
    directory.findProfile.mockResolvedValue({ id: 'p-1' });

    await expect(service.find(CONNECTION)).resolves.toEqual({
      userId: 'u-1',
      scopeKey: 'default',
      rooms: ['profile:p-1'],
    });
    expect(sessions.find).toHaveBeenCalledWith({ authorization: 'Bearer t', tenantId: 'default', transport: {} });
  });

  it('gives staff the messages of customers only when they want them', async () => {
    sessions.find.mockResolvedValue({ userId: 'u-1', isStaff: true });
    expect((await service.find(CONNECTION))?.rooms).toEqual(['staff:admins', 'staff:customer-events']);

    preferences.getForUser.mockResolvedValue({ customerEvents: false });
    expect((await service.find(CONNECTION))?.rooms).toEqual(['staff:admins']);
  });

  it('refuses everybody without a session', async () => {
    sessions.find.mockResolvedValue(null);
    await expect(service.find(CONNECTION)).resolves.toBeNull();
    expect(directory.findProfile).not.toHaveBeenCalled();
  });
});
