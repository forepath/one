import {
  AuthenticationType,
  ClientUserRole,
  ClientUsersService,
  type RequestWithUser,
  UserRole,
} from '@forepath/identity/backend';
import { HttpException, NotFoundException } from '@nestjs/common';

import { WorkspaceAccessService } from '../services/workspace-access.service';
import { WorkspaceAnswersService } from '../services/workspace-answers.service';
import { WorkspaceChangesService } from '../services/workspace-changes.service';
import { WorkspaceCredentialsService } from '../services/workspace-credentials.service';
import { WorkspaceListService } from '../services/workspace-list.service';
import { WorkspacesService } from '../services/workspaces.service';

import { ClientIsolationController } from './client-isolation.controller';
import { ClientUsersController } from './client-users.controller';
import { ClientsController } from './clients.controller';

const WORKSPACE = 'workspace';
const person = (id: string, role: string, amr?: string[]) =>
  ({ user: { id, roles: [role], ...(amr ? { amr } : {}) } }) as unknown as RequestWithUser;
const PEOPLE: Record<string, RequestWithUser> = {
  'API key': { apiKeyAuthenticated: true } as RequestWithUser,
  administrator: person('staff', 'admin'),
  manager: person('staff', 'manager'),
  'administrator with access token': person('staff', 'admin', ['pat']),
  'manager with access token': person('staff', 'manager', ['pat']),
  creator: person('creator', 'user'),
  'creator with access token': person('creator', 'user', ['pat']),
  'workspace administrator': person('workspace-admin', 'user'),
  member: person('member', 'user'),
  stranger: person('stranger', 'user'),
  nobody: {} as RequestWithUser,
};

function createWorkspaces() {
  const workspace = (id: string, userId: string) => ({
    id,
    name: id,
    userId,
    endpoint: 'https://manager.test',
    authenticationType: AuthenticationType.API_KEY,
  });
  const rows = [workspace(WORKSPACE, 'creator'), workspace('foreign', 'somebody')];
  const members = [
    { id: 'r1', clientId: WORKSPACE, userId: 'workspace-admin', role: ClientUserRole.ADMIN },
    { id: 'r2', clientId: WORKSPACE, userId: 'member', role: ClientUserRole.USER },
  ];
  const find = (id: string) => rows.find((row) => row.id === id) ?? null;
  const get = async (id: string) => {
    const row = find(id);

    if (!row) throw new NotFoundException(`Client with ID ${id} not found`);

    return row;
  };
  const clients = {
    findById: async (id: string) => find(id),
    getById: get,
    findByName: async () => null,
    listPage: async () => rows,
    listIds: async () => rows.map(({ id }) => id),
    listEndpoints: async () => rows,
    listReaders: async () => new Map(),
    listIdsByCreatorId: async (userId: string) => rows.filter((row) => row.userId === userId).map(({ id }) => id),
    update: async (id: string, changes: object) => ({ ...(await get(id)), ...changes }),
    delete: async (id: string) => void rows.splice(rows.indexOf(await get(id)), 1),
  };
  const users = {
    findByUserId: async (userId: string) => members.filter((entry) => entry.userId === userId),
    findByClientId: async (clientId: string) => members.filter((entry) => entry.clientId === clientId),
    findUserClientAccess: async (userId: string, clientId: string) =>
      members.find((entry) => entry.userId === userId && entry.clientId === clientId) ?? null,
    findByUserAndClient: async () => null,
    findByIdOrThrow: async (id: string) => members.find((entry) => entry.id === id),
    create: async (entry: object) => ({ id: 'r3', ...entry }),
    delete: async () => undefined,
  };
  const accounts = { findByEmail: async (email: string) => ({ id: 'new', email }), findById: async () => null };
  const ignore = jest.fn(async () => undefined);
  const hooks = {
    describeWorkspace: async () => ({}),
    announceCreated: ignore,
    announceUpdated: ignore,
    announceRemoved: ignore,
    removeByOwner: async () => false,
  };
  const host = { ping: async () => ({ reachable: true }), getConfiguration: ignore };
  const isolation = { summarize: ignore, getSummary: async () => ({}), probe: async () => ({}) };
  const access = new WorkspaceAccessService(clients as never, users as never);
  const answers = new WorkspaceAnswersService(
    clients as never,
    access,
    hooks as never,
    host as never,
    isolation as never,
  );
  const credentials = new WorkspaceCredentialsService({ clearCache: jest.fn() } as never, {} as never);
  const list = new WorkspaceListService(clients as never, users as never, access, answers, {} as never);
  const changes = new WorkspaceChangesService(
    clients as never,
    access,
    answers,
    credentials,
    hooks as never,
    { publish: jest.fn(), addListener: jest.fn() },
    { changed: jest.fn() } as never,
  );

  return {
    rows,
    access,
    workspaces: new ClientsController(list, changes, access, host as never),
    users: new ClientUsersController(
      new ClientUsersService(users as never, accounts as never, null, null),
      access,
      new WorkspacesService(clients as never),
    ),
    isolation: new ClientIsolationController(isolation as never, access),
  };
}

type Parts = ReturnType<typeof createWorkspaces>;

/** What the person gets from it. `null` stands for an empty answer. */
const ACTIONS: readonly (readonly [string, (parts: Parts, request: RequestWithUser) => Promise<unknown>])[] = [
  [
    'GET /clients',
    async ({ workspaces }, request) =>
      (await workspaces.getClients(10, 0, undefined, request)).map(({ id }) => id).join(' ') || 'none',
  ],
  [
    'ids for other lists',
    async ({ access }, request) => {
      const { id, roles, amr } = request.user ?? {};
      const role = roles?.[0] as UserRole | undefined;

      return (
        (await access.getAccessibleClientIds(id, role, !!request.apiKeyAuthenticated, { amr })).join(' ') || 'none'
      );
    },
  ],
  [
    'GET /clients/:id',
    async ({ workspaces }, request) => {
      const answer = await workspaces.getClient(WORKSPACE, request);

      return `${answer.canManageWorkspaceConfiguration ? 'may change' : 'read only'}, shared ${answer.sharedManagerWorkspaceCount}`;
    },
  ],
  ['GET /clients/:id/ping', ({ workspaces }, request) => workspaces.pingClient(WORKSPACE, request)],
  [
    'POST /clients/:id',
    ({ workspaces }, request) => workspaces.updateClient(WORKSPACE, { description: 'new' }, request),
  ],
  [
    'DELETE /clients/:id',
    async ({ workspaces, rows }, request) => {
      await workspaces.deleteClient(WORKSPACE, request);
      expect(rows.map(({ id }) => id)).toEqual(['foreign']);
    },
  ],
  ['GET /clients/:id/users', ({ users }, request) => users.getClientUsers(WORKSPACE, request)],
  [
    'POST /clients/:id/users (member)',
    ({ users }, request) =>
      users.addClientUser(WORKSPACE, { email: 'new@test.test', role: ClientUserRole.USER }, request),
  ],
  [
    'POST /clients/:id/users (administrator)',
    ({ users }, request) =>
      users.addClientUser(WORKSPACE, { email: 'new@test.test', role: ClientUserRole.ADMIN }, request),
  ],
  [
    'DELETE /clients/:id/users/:relationshipId (member)',
    ({ users }, request) => users.removeClientUser(WORKSPACE, 'r2', request),
  ],
  [
    'DELETE /clients/:id/users/:relationshipId (administrator)',
    ({ users }, request) => users.removeClientUser(WORKSPACE, 'r1', request),
  ],
  ['GET /clients/:id/isolation', ({ isolation }, request) => isolation.getIsolation(WORKSPACE, request)],
  ['POST /clients/:id/isolation/probe', ({ isolation }, request) => isolation.probeIsolation(WORKSPACE, request)],
  ['management for contributors', ({ access }, request) => access.ensureManagementAccess(WORKSPACE, request)],
  ['administration for contributors', async ({ access }, request) => access.ensureAdministrator(request)],
];

async function describeOutcome(action: (typeof ACTIONS)[number][1], request: RequestWithUser): Promise<string> {
  const parts = createWorkspaces();

  try {
    const answer = await action(parts, request);

    return typeof answer === 'string' ? answer : 'allowed';
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;

    if (parts.rows.length !== 2) throw new Error('A refused request has changed something');

    return `${error.getStatus()} ${error.message}`;
  }
}

/** Recorded before the workspaces became an area. A difference means that somebody may do more or less than before. */
describe('who may do what with a workspace', () => {
  const method = process.env.AUTHENTICATION_METHOD;

  beforeAll(() => {
    process.env.AUTHENTICATION_METHOD = 'users';
  });

  afterAll(() => {
    if (method === undefined) delete process.env.AUTHENTICATION_METHOD;
    else process.env.AUTHENTICATION_METHOD = method;
  });

  it('is the same as before', async () => {
    const lines: string[] = [];

    for (const [name, action] of ACTIONS) {
      lines.push(name);

      for (const [who, request] of Object.entries(PEOPLE)) {
        lines.push(`  ${who}: ${await describeOutcome(action, request)}`);
      }
    }

    expect(`\n${lines.join('\n')}\n`).toMatchInlineSnapshot(`
      "
      GET /clients
        API key: workspace foreign
        administrator: workspace foreign
        manager: workspace foreign
        administrator with access token: none
        manager with access token: none
        creator: workspace
        creator with access token: workspace
        workspace administrator: workspace
        member: workspace
        stranger: none
        nobody: none
      ids for other lists
        API key: workspace foreign
        administrator: workspace foreign
        manager: workspace foreign
        administrator with access token: none
        manager with access token: none
        creator: workspace
        creator with access token: workspace
        workspace administrator: workspace
        member: workspace
        stranger: none
        nobody: none
      GET /clients/:id
        API key: may change, shared 1
        administrator: may change, shared 1
        manager: may change, shared 1
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: may change, shared undefined
        creator with access token: may change, shared undefined
        workspace administrator: may change, shared undefined
        member: read only, shared undefined
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      GET /clients/:id/ping
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: allowed
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      POST /clients/:id
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: 403 Workspace admin or owner role required
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      DELETE /clients/:id
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: 403 Workspace admin or owner role required
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      GET /clients/:id/users
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: allowed
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      POST /clients/:id/users (member)
        API key: 403 You do not have permission to add users to this client
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: 403 You do not have permission to add users to this client
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      POST /clients/:id/users (administrator)
        API key: 403 You do not have permission to add users to this client
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: 403 Client admins can only add users with "user" role
        member: 403 You do not have permission to add users to this client
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      DELETE /clients/:id/users/:relationshipId (member)
        API key: 403 You do not have permission to remove users from this client
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: 403 You do not have permission to remove users from this client
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      DELETE /clients/:id/users/:relationshipId (administrator)
        API key: 403 You do not have permission to remove users from this client
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: 403 Client admins cannot remove other admins
        member: 403 You do not have permission to remove users from this client
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      GET /clients/:id/isolation
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: allowed
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      POST /clients/:id/isolation/probe
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: 403 Workspace admin or owner role required
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      management for contributors
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: 403 You do not have access to this client
        manager with access token: 403 You do not have access to this client
        creator: allowed
        creator with access token: allowed
        workspace administrator: allowed
        member: 403 Workspace admin or owner role required
        stranger: 403 You do not have access to this client
        nobody: 403 You do not have access to this client
      administration for contributors
        API key: allowed
        administrator: allowed
        manager: allowed
        administrator with access token: allowed
        manager with access token: allowed
        creator: 403 Admin only
        creator with access token: 403 Admin only
        workspace administrator: 403 Admin only
        member: 403 Admin only
        stranger: 403 Admin only
        nobody: 403 Admin only
      "
    `);
  });
});
