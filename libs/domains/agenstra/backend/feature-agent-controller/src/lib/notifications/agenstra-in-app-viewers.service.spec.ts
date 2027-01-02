import { AgenstraInAppViewersService } from './agenstra-in-app-viewers.service';

const CONNECTION = { headers: { authorization: 'Bearer t' }, auth: {}, transport: {} };
const SESSION = { userId: 'u-1', userRole: 'user', isApiKeyAuth: false, amr: ['pwd'] };

describe('AgenstraInAppViewersService', () => {
  const validateAndGetUser = jest.fn();
  const findById = jest.fn();
  const getAccessibleClientIds = jest.fn();
  const service = new AgenstraInAppViewersService(
    { validateAndGetUser } as never,
    { findById } as never,
    { getAccessibleClientIds } as never,
  );
  const find = (session: unknown, user: unknown, accessible: string[] = ['c-1', 'c-2']) => {
    validateAndGetUser.mockResolvedValue(session);
    findById.mockResolvedValue(user);
    getAccessibleClientIds.mockResolvedValue(accessible);

    return service.find(CONNECTION);
  };

  beforeEach(() => jest.resetAllMocks());

  it('gives people the events of their workspaces', async () => {
    const user = { id: 'u-1', role: 'user', lockedAt: null };

    await expect(find(SESSION, user)).resolves.toEqual({
      userId: 'u-1',
      scopeKey: 'instance',
      rooms: ['client:c-1', 'client:c-2'],
    });
    expect(getAccessibleClientIds).toHaveBeenCalledWith('u-1', 'user', false, { amr: ['pwd'] });
    expect(validateAndGetUser).toHaveBeenCalledWith('Bearer t', undefined, { transportSocket: {} });
    expect((await find(SESSION, user, []))?.rooms).toEqual([]);
  });

  it.each(['admin', 'manager'])(
    'gives %s the events of all workspaces, by the role that they have now',
    async (role) => {
      expect((await find(SESSION, { id: 'u-1', role, lockedAt: null }))?.rooms).toEqual(['staff:admins']);
      expect(getAccessibleClientIds).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['invalid tokens', null, { role: 'admin', lockedAt: null }],
    ['the static credential', { isApiKeyAuth: true }, { role: 'admin', lockedAt: null }],
    ['personal access tokens', { ...SESSION, amr: ['pat'] }, { role: 'admin', lockedAt: null }],
    ['locked users', SESSION, { role: 'user', lockedAt: new Date() }],
    ['deleted users', SESSION, null],
  ])('refuses %s', async (_label, session, user) => {
    await expect(find(session, user)).resolves.toBeNull();
  });
});
