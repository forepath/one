import {
  AuthenticationType,
  type ClientEntity,
  type ClientUsersRepository,
  type OidcClientCredentialsService,
  type UserRole,
} from '@forepath/identity/backend';

import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';
import type { ClientResponseDto } from '../dto/client-response.dto';
import type { CreateClientResponseDto } from '../dto/create-client-response.dto';
import type { CreateClientDto } from '../dto/create-client.dto';
import type { UpdateClientDto } from '../dto/update-client.dto';
import type { ClientsRepository } from '../repositories/clients.repository';
import { WorkspaceAccessService } from '../services/workspace-access.service';
import { WorkspaceAnswersService } from '../services/workspace-answers.service';
import { WorkspaceChangesService } from '../services/workspace-changes.service';
import { WorkspaceCredentialsService } from '../services/workspace-credentials.service';
import type { WorkspaceHooksService } from '../services/workspace-hooks.service';
import type { WorkspaceHostService } from '../services/workspace-host.service';
import { WorkspaceListService } from '../services/workspace-list.service';

export const TRUSTED_OIDC_ISSUER = 'https://idp.example.com/realms/test';

export const API_KEY_CLIENT: ClientEntity = {
  id: 'test-uuid',
  name: 'Test Client',
  description: 'Test Description',
  endpoint: 'https://example.com/api',
  authenticationType: AuthenticationType.API_KEY,
  apiKey: 'test-api-key-123',
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
};

export const OIDC_CLIENT: ClientEntity = {
  id: 'oidc-client-uuid',
  name: 'OIDC Client',
  description: 'OIDC Client Description',
  endpoint: 'https://example.com/api',
  authenticationType: AuthenticationType.OIDC,
  oidcClientId: 'oidc-client-id',
  oidcClientSecret: 'oidc-client-secret',
  oidcIssuer: null,
  oidcScope: null,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
};

/** The services for workspaces as they work together, without a database, an agent manager and other areas. */
export class WorkspaceServicesFixture {
  readonly repository = {
    getById: jest.fn(),
    findById: jest.fn(),
    findByName: jest.fn(),
    listPage: jest.fn(),
    listIds: jest.fn(),
    listEndpoints: jest.fn().mockResolvedValue([]),
    listIdsByCreatorId: jest.fn(),
    listFiltered: jest.fn(),
    listByIds: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    listReaders: jest.fn().mockResolvedValue(new Map([['test-uuid', ['owner', 'member']]])),
  } as unknown as jest.Mocked<ClientsRepository>;
  readonly members = {
    findUserClientAccess: jest.fn(),
    findByUserId: jest.fn(),
  } as unknown as jest.Mocked<ClientUsersRepository>;
  readonly tokens = {
    getAccessToken: jest.fn(),
    clearCache: jest.fn(),
  } as unknown as jest.Mocked<OidcClientCredentialsService>;
  readonly host = { getConfiguration: jest.fn() } as unknown as jest.Mocked<WorkspaceHostService>;
  readonly hooks = {
    describeWorkspace: jest.fn().mockResolvedValue({ isAutoProvisioned: false }),
    announceCreated: jest.fn(),
    announceUpdated: jest.fn(),
    announceRemoved: jest.fn(),
    removeByOwner: jest.fn().mockResolvedValue(false),
  } as unknown as jest.Mocked<WorkspaceHooksService>;
  readonly isolation = { summarize: jest.fn().mockResolvedValue(undefined) };
  readonly searchIndex = { isEnabled: jest.fn().mockReturnValue(false), searchIds: jest.fn() };
  readonly live = { changed: jest.fn() };
  readonly events = { publish: jest.fn(), addListener: jest.fn() };

  readonly access = new WorkspaceAccessService(this.repository, this.members);
  readonly answers = new WorkspaceAnswersService(
    this.repository,
    this.access,
    this.hooks,
    this.host,
    this.isolation as never,
  );
  readonly credentials = new WorkspaceCredentialsService(this.tokens, WORKSPACES_SETTINGS.values);
  readonly list = new WorkspaceListService(
    this.repository,
    this.members,
    this.access,
    this.answers,
    this.searchIndex as never,
  );
  readonly changes = new WorkspaceChangesService(
    this.repository,
    this.access,
    this.answers,
    this.credentials,
    this.hooks,
    this.events,
    this.live as never,
  );

  async create(
    dto: CreateClientDto,
    userId?: string,
    userRole?: UserRole,
    isApiKeyAuth = false,
  ): Promise<CreateClientResponseDto> {
    return await this.changes.create(dto, { userId, userRole, isApiKeyAuth });
  }

  async update(
    id: string,
    dto: UpdateClientDto,
    userId?: string,
    userRole?: UserRole,
    isApiKeyAuth = false,
  ): Promise<ClientResponseDto> {
    return await this.changes.update(id, dto, { userId, userRole, isApiKeyAuth });
  }

  async remove(id: string, userId?: string, userRole?: UserRole, isApiKeyAuth = false): Promise<void> {
    await this.changes.remove(id, { userId, userRole, isApiKeyAuth });
  }

  async findAll(
    limit: number,
    offset: number,
    userId?: string,
    userRole?: UserRole,
    isApiKeyAuth = false,
    { amr, search }: { amr?: string[]; search?: string } = {},
  ): Promise<ClientResponseDto[]> {
    return await this.list.list({ limit, offset, search }, { userId, userRole, isApiKeyAuth, amr });
  }

  async findOne(id: string, userId?: string, userRole?: UserRole, isApiKeyAuth = false): Promise<ClientResponseDto> {
    return await this.list.get(id, { userId, userRole, isApiKeyAuth });
  }
}

/** Keeps the sign-in settings of the computer that runs the tests out of them. */
export function useSignInWithAccounts(env: NodeJS.ProcessEnv): void {
  const names = ['AUTHENTICATION_METHOD', 'STATIC_API_KEY', 'OIDC_ISSUER'] as const;
  const before = names.map((name) => env[name]);

  beforeEach(() => {
    delete env.AUTHENTICATION_METHOD;
    delete env.STATIC_API_KEY;
    env.OIDC_ISSUER = TRUSTED_OIDC_ISSUER;
  });

  afterEach(() => {
    names.forEach((name, index) => {
      const value = before[index];

      if (value === undefined) delete env[name];
      else env[name] = value;
    });
  });
}
