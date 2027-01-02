import { WORKSPACE_ACCESS } from '@agenstra/workspaces-api';
import { UserRole } from '@forepath/identity/backend';
import { ForbiddenException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { ProvisionedServersService } from '../services/provisioned-servers.service';
import { ServerCatalogService } from '../services/server-catalog.service';
import { ServerProvisioningService } from '../services/server-provisioning.service';

import { ClientProvisioningController } from './client-provisioning.controller';

const WORKSPACE = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const ORDER = { providerType: 'acme', serverType: 't', name: 'server', authenticationType: 'api_key' };

describe('ClientProvisioningController', () => {
  const catalog = { listProviders: jest.fn(), listServerTypes: jest.fn(), listLocations: jest.fn() };
  const provisioning = { provision: jest.fn() };
  const servers = { getInformation: jest.fn(), removeByWorkspace: jest.fn() };
  const access = { ensureReadAccess: jest.fn(), ensureManagementAccess: jest.fn(), getUserId: jest.fn() };
  let app: INestApplication;
  let address: string;
  const send = async (method: string, path: string, body?: object): Promise<{ status: number; body: unknown }> => {
    const answer = await fetch(`${address}/clients/${path}`, {
      method,
      ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
    });
    const text = await answer.text();

    return { status: answer.status, body: text && JSON.parse(text) };
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ limit: 1000, ttl: 60_000 }])],
      controllers: [ClientProvisioningController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: ServerCatalogService, useValue: catalog },
        { provide: ServerProvisioningService, useValue: provisioning },
        { provide: ProvisionedServersService, useValue: servers },
        { provide: WORKSPACE_ACCESS, useValue: access },
      ],
    }).compile();

    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    app.use((request: { user: object }, _response: unknown, next: () => void) => {
      request.user = { id: 'u1', roles: [UserRole.USER], amr: ['pat'] };
      next();
    });
    await app.listen(0, '127.0.0.1');
    address = await app.getUrl();
  });

  afterEach(async () => await app.close());

  it('lists what can be chosen', async () => {
    catalog.listProviders.mockReturnValue([{ type: 'acme', displayName: 'Acme' }]);
    catalog.listServerTypes.mockResolvedValue([{ id: 't' }]);
    catalog.listLocations.mockResolvedValue([{ id: 'x1' }]);

    await expect(send('GET', 'provisioning/providers')).resolves.toEqual({
      status: 200,
      body: [{ type: 'acme', displayName: 'Acme' }],
    });
    await expect(send('GET', 'provisioning/providers/acme/server-types?location=eu-west-1')).resolves.toEqual({
      status: 200,
      body: [{ id: 't' }],
    });
    await expect(send('GET', 'provisioning/providers/acme/locations')).resolves.toEqual({
      status: 200,
      body: [{ id: 'x1' }],
    });
    expect(catalog.listServerTypes).toHaveBeenCalledWith('acme', 'eu-west-1');
    expect(catalog.listLocations).toHaveBeenCalledWith('acme');
  });

  it.each(['..%2F..', 'a b', `x${'y'.repeat(63)}`])('refuses the location %s', async (location) => {
    await expect(send('GET', `provisioning/providers/acme/server-types?location=${location}`)).resolves.toMatchObject({
      status: 400,
      body: { message: 'location is invalid' },
    });
    expect(catalog.listServerTypes).not.toHaveBeenCalled();
  });

  it('orders a server for the user', async () => {
    provisioning.provision.mockResolvedValue({ id: WORKSPACE });

    await expect(send('POST', 'provisioning/provision', ORDER)).resolves.toEqual({
      status: 201,
      body: { id: WORKSPACE },
    });
    expect(provisioning.provision).toHaveBeenCalledWith(ORDER, {
      userId: 'u1',
      userRole: UserRole.USER,
      isApiKeyAuth: false,
    });
  });

  it('orders at most five servers per minute', async () => {
    const statuses: number[] = [];

    for (let i = 0; i < 6; i++) statuses.push((await send('POST', 'provisioning/provision', ORDER)).status);

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    expect(provisioning.provision).toHaveBeenCalledTimes(5);
    expect((await send('GET', 'provisioning/providers')).status).toBe(200);
  });

  it('shows the server of a workspace', async () => {
    servers.getInformation.mockResolvedValue({ serverId: 's1', providerType: 'acme' });

    await expect(send('GET', `${WORKSPACE}/provisioning/info`)).resolves.toEqual({
      status: 200,
      body: { serverId: 's1', providerType: 'acme' },
    });
    expect(access.ensureReadAccess).toHaveBeenCalledWith(WORKSPACE, expect.anything());
  });

  it('deletes the server together with the workspace', async () => {
    access.getUserId.mockReturnValue('u1');

    await expect(send('DELETE', `${WORKSPACE}/provisioning`)).resolves.toEqual({ status: 204, body: '' });
    expect(access.ensureManagementAccess).toHaveBeenCalledWith(WORKSPACE, expect.anything());
    expect(servers.removeByWorkspace).toHaveBeenCalledWith(WORKSPACE, 'u1');
  });

  it('only does something after the check of the access', async () => {
    access.ensureReadAccess.mockRejectedValue(new ForbiddenException());
    access.ensureManagementAccess.mockRejectedValue(new ForbiddenException());

    expect((await send('GET', `${WORKSPACE}/provisioning/info`)).status).toBe(403);
    expect((await send('DELETE', `${WORKSPACE}/provisioning`)).status).toBe(403);
    expect(servers.getInformation).not.toHaveBeenCalled();
    expect(servers.removeByWorkspace).not.toHaveBeenCalled();
  });
});
