import type { WorkspaceHostConfiguration } from '@agenstra/workspaces-api';
import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';
import { BadRequestException } from '@nestjs/common';

import type { CreateClientDto } from '../dto/create-client.dto';
import type { UpdateClientDto } from '../dto/update-client.dto';
import {
  API_KEY_CLIENT,
  OIDC_CLIENT,
  TRUSTED_OIDC_ISSUER,
  useSignInWithAccounts,
  WorkspaceServicesFixture,
} from '../testing/workspace-services.testing';

describe('WorkspaceChangesService', () => {
  let fixture: WorkspaceServicesFixture;

  useSignInWithAccounts(process.env);

  beforeEach(() => {
    jest.clearAllMocks();
    fixture = new WorkspaceServicesFixture();
  });

  describe('create', () => {
    it('should create new client with auto-generated API key for API_KEY type', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        description: 'New Description',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };
      const createdClient: ClientEntity = {
        ...API_KEY_CLIENT,
        name: createDto.name,
        description: createDto.description,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        apiKey: 'generated-api-key',
      };

      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.create.mockResolvedValue(createdClient);

      const result = await fixture.create(createDto);

      expect(result.id).toBe(API_KEY_CLIENT.id);
      expect(result.name).toBe(createDto.name);
      expect(result.description).toBe(createDto.description);
      expect(result.endpoint).toBe(createDto.endpoint);
      expect(result.authenticationType).toBe(AuthenticationType.API_KEY);
      expect(result.apiKey).toBeDefined();
      expect(result.apiKey?.length).toBeGreaterThan(0);
      expect(typeof result.apiKey).toBe('string');
      expect(fixture.repository.findByName).toHaveBeenCalledWith(createDto.name);
      expect(fixture.repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: createDto.description,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: expect.any(String),
          userId: undefined,
        }),
      );
      expect(fixture.hooks.announceCreated).toHaveBeenCalledWith(
        expect.not.objectContaining({ apiKey: expect.anything() }),
        undefined,
      );
    });

    it('should create client without description', async () => {
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };
      const createdClient: ClientEntity = {
        ...API_KEY_CLIENT,
        name: createDto.name,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        description: undefined,
      };

      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.create.mockResolvedValue(createdClient);

      const result = await fixture.create(createDto);

      expect(result.name).toBe(createDto.name);
      expect(result.description).toBeUndefined();
      expect(fixture.repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: undefined,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: expect.any(String),
          userId: undefined,
        }),
      );
    });

    it('should create client with provided API key', async () => {
      const providedApiKey = 'custom-api-key-12345';
      const createDto: CreateClientDto = {
        name: 'New Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
        apiKey: providedApiKey,
      };
      const createdClient: ClientEntity = {
        ...API_KEY_CLIENT,
        name: createDto.name,
        endpoint: createDto.endpoint,
        authenticationType: createDto.authenticationType,
        apiKey: providedApiKey,
      };

      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.create.mockResolvedValue(createdClient);

      const result = await fixture.create(createDto);

      expect(result.apiKey).toBe(providedApiKey);
      expect(fixture.repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: createDto.name,
          description: undefined,
          endpoint: createDto.endpoint,
          authenticationType: createDto.authenticationType,
          apiKey: providedApiKey,
          userId: undefined,
        }),
      );
    });

    it('should throw BadRequestException when client name already exists', async () => {
      const createDto: CreateClientDto = {
        name: 'Existing Client',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
      };

      fixture.repository.findByName.mockResolvedValue(API_KEY_CLIENT);

      await expect(fixture.create(createDto)).rejects.toThrow(BadRequestException);
      await expect(fixture.create(createDto)).rejects.toThrow("Client with name 'Existing Client' already exists");
    });
  });

  describe('update', () => {
    it('should update client with config', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
        description: 'Updated Description',
      };
      const updatedClient = { ...API_KEY_CLIENT, ...updateDto } as ClientEntity;
      const mockConfig: WorkspaceHostConfiguration = {
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        agentTypes: [
          {
            type: 'opencode',
            displayName: 'Cursor',
            capabilities: {
              transport: 'opencode-http',
              supportsChat: true,
              supportsStreaming: true,
              supportsToolEvents: true,
              supportsQuestions: true,
            },
          },
        ],
      };

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.update.mockResolvedValue(updatedClient);
      fixture.host.getConfiguration.mockResolvedValue(mockConfig);

      const result = await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.name).toBe(updateDto.name);
      expect(result.description).toBe(updateDto.description);
      expect(result.config).toEqual(mockConfig);
      expect(fixture.repository.update).toHaveBeenCalled();
      expect(fixture.host.getConfiguration).toHaveBeenCalledWith('test-uuid');
    });

    it('should update endpoint', async () => {
      const updateDto: UpdateClientDto = {
        endpoint: 'https://new-example.com/api',
        apiKey: 're-entered-key',
      };
      const updatedClient = { ...API_KEY_CLIENT, endpoint: updateDto.endpoint } as ClientEntity;

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.findById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.update.mockResolvedValue(updatedClient);

      const result = await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.endpoint).toBe(updateDto.endpoint);
      expect(fixture.repository.update).toHaveBeenCalledWith(
        'test-uuid',
        expect.objectContaining({ endpoint: 'https://new-example.com/api', apiKey: 're-entered-key' }),
      );
    });

    it('should throw BadRequestException when new name conflicts', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Conflicting Name',
      };
      const conflictingClient = { ...API_KEY_CLIENT, id: 'different-id' };

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(conflictingClient);

      await expect(fixture.update('test-uuid', updateDto, undefined, undefined, true)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should allow updating to same name', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Test Client',
      };
      const updatedClient = { ...API_KEY_CLIENT, name: updateDto.name } as ClientEntity;

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.update.mockResolvedValue(updatedClient);

      const result = await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.name).toBe(updateDto.name);
    });

    it('should remove undefined fields from update', async () => {
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
      };
      const updatedClient = { ...API_KEY_CLIENT, name: updateDto.name } as ClientEntity;

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.update.mockResolvedValue(updatedClient);

      await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(fixture.repository.update).toHaveBeenCalledWith('test-uuid', {
        name: updateDto.name,
      });
    });

    it('should update API key', async () => {
      const newApiKey = 'new-api-key-12345';
      const updateDto: UpdateClientDto = {
        apiKey: newApiKey,
      };
      const updatedClient = { ...API_KEY_CLIENT, apiKey: newApiKey } as ClientEntity;

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.update.mockResolvedValue(updatedClient);

      const result = await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result).not.toHaveProperty('apiKey');
      expect(fixture.repository.update).toHaveBeenCalledWith('test-uuid', {
        apiKey: newApiKey,
      });
    });

    it('should update API key along with other fields', async () => {
      const newApiKey = 'new-api-key-12345';
      const updateDto: UpdateClientDto = {
        name: 'Updated Client',
        apiKey: newApiKey,
      };
      const updatedClient = { ...API_KEY_CLIENT, name: updateDto.name, apiKey: newApiKey } as ClientEntity;

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findByName.mockResolvedValue(null);
      fixture.repository.update.mockResolvedValue(updatedClient);

      const result = await fixture.update('test-uuid', updateDto, undefined, undefined, true);

      expect(result.name).toBe(updateDto.name);
      expect(result).not.toHaveProperty('apiKey');
      expect(fixture.repository.update).toHaveBeenCalledWith('test-uuid', {
        name: updateDto.name,
        apiKey: newApiKey,
      });
    });
  });

  describe('remove', () => {
    it('should delete client', async () => {
      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.delete.mockResolvedValue(undefined);

      await fixture.remove('test-uuid', undefined, undefined, true);

      expect(fixture.repository.getById).toHaveBeenCalledWith('test-uuid');
      expect(fixture.repository.delete).toHaveBeenCalledWith('test-uuid');
      expect(fixture.hooks.announceRemoved).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'test-uuid' }),
        undefined,
      );
      expect(fixture.hooks.announceRemoved.mock.invocationCallOrder[0]).toBeLessThan(
        fixture.repository.delete.mock.invocationCallOrder[0],
      );
    });

    it('tells the consoles of those who could see it, after it is gone', async () => {
      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);

      await fixture.remove('test-uuid', undefined, undefined, true);

      expect(fixture.live.changed).toHaveBeenCalledWith(expect.objectContaining({ area: 'workspaces' }), {
        id: 'test-uuid',
        action: 'deleted',
        userIds: ['owner', 'member'],
      });
      expect(fixture.repository.listReaders.mock.invocationCallOrder[0]).toBeLessThan(
        fixture.repository.delete.mock.invocationCallOrder[0],
      );
      expect(fixture.live.changed.mock.invocationCallOrder[0]).toBeGreaterThan(
        fixture.repository.delete.mock.invocationCallOrder[0],
      );
    });

    it('should clear token cache when deleting OIDC client', async () => {
      fixture.repository.getById.mockResolvedValue(OIDC_CLIENT);
      fixture.repository.delete.mockResolvedValue(undefined);

      await fixture.remove('oidc-client-uuid', undefined, undefined, true);

      expect(fixture.tokens.clearCache).toHaveBeenCalledWith(TRUSTED_OIDC_ISSUER, 'oidc-client-id');
      expect(fixture.repository.delete).toHaveBeenCalledWith('oidc-client-uuid');
    });
  });

  describe('removeWithServer', () => {
    it('leaves the workspace to the owner of its server', async () => {
      fixture.hooks.removeByOwner.mockResolvedValue(true);

      await fixture.changes.removeWithServer('test-uuid', { isApiKeyAuth: true });

      expect(fixture.repository.delete).not.toHaveBeenCalled();
    });

    it('removes a workspace without such a server itself', async () => {
      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);

      await fixture.changes.removeWithServer('test-uuid', { isApiKeyAuth: true });

      expect(fixture.repository.delete).toHaveBeenCalledWith('test-uuid');
      expect(fixture.events.publish).toHaveBeenCalledWith(
        'client.deleted',
        expect.objectContaining({ clientId: 'test-uuid' }),
      );
    });
  });

  describe('announceChange', () => {
    it('lets open consoles load the workspace again', () => {
      fixture.changes.announceChange('test-uuid');

      expect(fixture.live.changed).toHaveBeenCalledWith(expect.objectContaining({ area: 'workspaces' }), {
        id: 'test-uuid',
        action: 'updated',
      });
    });
  });
});
