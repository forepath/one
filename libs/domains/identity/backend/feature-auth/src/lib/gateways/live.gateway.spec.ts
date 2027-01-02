import { UserRole } from '@forepath/identity/backend/util-auth';
import {
  LIVE_WATCH_MESSAGE,
  type LiveBusService,
  type LiveModuleOptions,
  type LiveRegistry,
  type LiveViewer,
  type SocketSignIn,
} from '@forepath/shared/backend/util-live';
import type { Socket } from 'socket.io';

import { LIVE_SOCKET_INBOUND_SCOPES } from '../constants/live-socket.scopes';
import type { UsersRepository } from '../repositories/users.repository';
import type { SocketAuthService } from '../services/socket-auth.service';

import { LiveGateway } from './live.gateway';

const socket = { handshake: { headers: { authorization: 'Bearer x' }, auth: { tenantId: 'acme' } }, request: {} };

class TestGateway extends LiveGateway {
  signIn(): Promise<SocketSignIn<LiveViewer> | null> {
    return this.authenticate(socket as unknown as Socket);
  }
}

describe('LiveGateway', () => {
  const validateAndGetUser = jest.fn();
  const findById = jest.fn();
  const scopeOfConnection = jest.fn();
  const gateway = new TestGateway(
    {} as LiveBusService,
    {} as LiveRegistry,
    { scopeOfConnection } as unknown as LiveModuleOptions,
    { validateAndGetUser } as unknown as SocketAuthService,
    { findById } as unknown as UsersRepository,
  );

  beforeEach(() => {
    scopeOfConnection.mockReturnValue({ scopeKey: 'acme', tenantId: 'acme' });
    validateAndGetUser.mockResolvedValue({ userId: 'anna', amr: ['pwd'], isApiKeyAuth: false });
    findById.mockResolvedValue({ id: 'anna', role: UserRole.MANAGER, lockedAt: null });
  });

  it('signs in with the session of the console and the current role', async () => {
    const signIn = await gateway.signIn();

    expect(signIn?.viewer).toMatchObject({
      userId: 'anna',
      scopeKey: 'acme',
      roles: [UserRole.MANAGER],
      usesToken: false,
    });
    expect(signIn?.viewer.hasScope('invoices:read')).toBe(true);
    expect(validateAndGetUser).toHaveBeenCalledWith('Bearer x', 'acme', expect.objectContaining({ websocket: 'live' }));
  });

  it('refuses without a tenant, without a session, for locked and for removed accounts', async () => {
    scopeOfConnection.mockReturnValueOnce(null);
    expect(await gateway.signIn()).toBeNull();
    validateAndGetUser.mockResolvedValueOnce(null);
    expect(await gateway.signIn()).toBeNull();
    findById.mockResolvedValueOnce({ id: 'anna', role: UserRole.USER, lockedAt: new Date() });
    expect(await gateway.signIn()).toBeNull();
    findById.mockResolvedValueOnce(null);
    expect(await gateway.signIn()).toBeNull();
  });

  it('notices a lock with the next check', async () => {
    const signIn = await gateway.signIn();

    findById.mockResolvedValue({ id: 'anna', role: UserRole.MANAGER, lockedAt: new Date() });

    expect(await signIn?.revalidate()).toBeNull();
  });

  it('limits an access token to its scopes', async () => {
    validateAndGetUser.mockResolvedValue({
      userId: 'anna',
      amr: ['pat'],
      isApiKeyAuth: false,
      scopes: ['websocket:live:read', 'invoices:read'],
    });

    const viewer = (await gateway.signIn())?.viewer;

    expect(viewer?.usesToken).toBe(true);
    expect(viewer?.hasScope('invoices:read')).toBe(true);
    expect(viewer?.hasScope('offers:read')).toBe(false);
    expect(LIVE_SOCKET_INBOUND_SCOPES[LIVE_WATCH_MESSAGE]).toEqual(['websocket:live:read']);
  });

  it('accepts the fixed access key of an installation as administrator', async () => {
    validateAndGetUser.mockResolvedValue({ isApiKeyAuth: true, user: { id: 'api-key' } });

    expect((await gateway.signIn())?.viewer).toMatchObject({ userId: 'api-key', roles: [UserRole.ADMIN] });
  });
});
