import { AuthenticationType, ClientUsersRepository } from '@forepath/identity/backend';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ClientResponseDto } from '../dto/client-response.dto';
import { ProvisionServerDto } from '../dto/provision-server.dto';
import { ProvisionedServerResponseDto } from '../dto/provisioned-server-response.dto';
import { ProvisioningProviderFactory } from '../providers/provisioning-provider.factory';
import { ProvisioningProvider } from '../providers/provisioning-provider.interface';
import { ClientsRepository } from '../repositories/clients.repository';
import { ProvisioningService } from '../services/provisioning.service';

import { ClientProvisioningController } from './client-provisioning.controller';

describe('ClientProvisioningController', () => {
  let controller: ClientProvisioningController;
  let provisioningService: jest.Mocked<ProvisioningService>;
  let provisioningProviderFactory: jest.Mocked<ProvisioningProviderFactory>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const mockClientResponse: ClientResponseDto = {
    id: 'test-uuid',
    name: 'Test Client',
    description: 'Test Description',
    endpoint: 'https://example.com/api',
    authenticationType: AuthenticationType.API_KEY,
    isAutoProvisioned: false,
    canManageWorkspaceConfiguration: true,
    config: {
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
    },
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockProvisioningService = {
    provisionServer: jest.fn(),
    deleteProvisionedServer: jest.fn(),
    getServerInfo: jest.fn(),
  };
  const mockProvisioningProviderFactory = {
    getConfiguredProviders: jest.fn(() => []),
    isProviderConfigured: jest.fn(),
    getProvider: jest.fn(),
    getRegisteredTypes: jest.fn(),
  };
  const mockClientsRepository = {
    findById: jest.fn(),
    findByIdOrThrow: jest.fn(),
  };
  const mockClientUsersRepository = {
    findUserClientAccess: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClientProvisioningController],
      providers: [
        {
          provide: ProvisioningService,
          useValue: mockProvisioningService,
        },
        {
          provide: ProvisioningProviderFactory,
          useValue: mockProvisioningProviderFactory,
        },
        {
          provide: ClientsRepository,
          useValue: mockClientsRepository,
        },
        {
          provide: ClientUsersRepository,
          useValue: mockClientUsersRepository,
        },
      ],
    }).compile();

    controller = module.get<ClientProvisioningController>(ClientProvisioningController);
    provisioningService = module.get(ProvisioningService);
    provisioningProviderFactory = module.get(ProvisioningProviderFactory);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getProvisioningProviders', () => {
    it('should return array of provisioning providers', async () => {
      const mockProvider: ProvisioningProvider = {
        getType: jest.fn().mockReturnValue('hetzner'),
        getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
        getServerTypes: jest.fn(),
        getLocations: jest.fn(),
        provisionServer: jest.fn(),
        deleteServer: jest.fn(),
        getServerInfo: jest.fn(),
      };

      provisioningProviderFactory.getConfiguredProviders.mockReturnValue([mockProvider]);

      const result = await controller.getProvisioningProviders();

      expect(result).toEqual([
        {
          type: 'hetzner',
          displayName: 'Hetzner Cloud',
        },
      ]);
      expect(provisioningProviderFactory.getConfiguredProviders).toHaveBeenCalled();
    });
  });

  describe('getServerTypes', () => {
    it('should return server types for a provider', async () => {
      const mockServerTypes = [
        {
          id: 'cx11',
          name: 'CX11',
          cores: 1,
          memory: 2,
          disk: 20,
          priceMonthly: 3.29,
          priceHourly: 0.01,
        },
      ];
      const mockProvider: ProvisioningProvider = {
        getType: jest.fn().mockReturnValue('hetzner'),
        getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
        getServerTypes: jest.fn().mockResolvedValue(mockServerTypes),
        getLocations: jest.fn(),
        provisionServer: jest.fn(),
        deleteServer: jest.fn(),
        getServerInfo: jest.fn(),
      };

      provisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      provisioningProviderFactory.getProvider.mockReturnValue(mockProvider);

      const result = await controller.getServerTypes('hetzner');

      expect(result).toEqual(mockServerTypes);
      expect(provisioningProviderFactory.isProviderConfigured).toHaveBeenCalledWith('hetzner');
      expect(provisioningProviderFactory.getProvider).toHaveBeenCalledWith('hetzner');
      expect(mockProvider.getServerTypes).toHaveBeenCalled();
    });

    it('should throw BadRequestException when provider is not available', async () => {
      provisioningProviderFactory.isProviderConfigured.mockReturnValue(false);
      provisioningProviderFactory.getRegisteredTypes.mockReturnValue(['hetzner']);

      await expect(controller.getServerTypes('invalid-provider')).rejects.toThrow(BadRequestException);
      expect(provisioningProviderFactory.isProviderConfigured).toHaveBeenCalledWith('invalid-provider');
    });
  });

  describe('getLocations', () => {
    it('should return locations for a provider', async () => {
      const mockLocations = [{ id: 'fsn1', name: 'Falkenstein' }];
      const mockProvider: ProvisioningProvider = {
        getType: jest.fn().mockReturnValue('hetzner'),
        getDisplayName: jest.fn().mockReturnValue('Hetzner Cloud'),
        getServerTypes: jest.fn(),
        getLocations: jest.fn().mockResolvedValue(mockLocations),
        provisionServer: jest.fn(),
        deleteServer: jest.fn(),
        getServerInfo: jest.fn(),
      };

      provisioningProviderFactory.isProviderConfigured.mockReturnValue(true);
      provisioningProviderFactory.getProvider.mockReturnValue(mockProvider);

      const result = await controller.getLocations('hetzner');

      expect(result).toEqual(mockLocations);
      expect(mockProvider.getLocations).toHaveBeenCalled();
    });

    it('should throw BadRequestException when provider is not available', async () => {
      provisioningProviderFactory.isProviderConfigured.mockReturnValue(false);
      provisioningProviderFactory.getRegisteredTypes.mockReturnValue(['hetzner']);

      await expect(controller.getLocations('invalid-provider')).rejects.toThrow(BadRequestException);
    });
  });

  describe('provisionServer', () => {
    it('should provision a server and create a client', async () => {
      const provisionDto: ProvisionServerDto = {
        providerType: 'hetzner',
        serverType: 'cx11',
        name: 'test-server',
        description: 'Test server',
        location: 'fsn1',
        authenticationType: AuthenticationType.API_KEY,
      };
      const mockResponse: ProvisionedServerResponseDto = {
        ...mockClientResponse,
        isAutoProvisioned: true,
        providerType: 'hetzner',
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverStatus: 'running',
      };

      provisioningService.provisionServer.mockResolvedValue(mockResponse);

      const result = await controller.provisionServer(provisionDto);

      expect(result).toEqual(mockResponse);
      expect(provisioningService.provisionServer).toHaveBeenCalledWith(provisionDto, undefined, undefined, false);
    });
  });

  describe('getServerInfo', () => {
    it('should return server information for a provisioned client', async () => {
      const mockServerInfo = {
        serverId: 'server-123',
        serverName: 'test-server',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.1',
        serverStatus: 'running',
        providerType: 'hetzner',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      provisioningService.getServerInfo.mockResolvedValue(mockServerInfo);

      const result = await controller.getServerInfo('client-uuid', mockReq);

      expect(result).toEqual(mockServerInfo);
      expect(provisioningService.getServerInfo).toHaveBeenCalledWith('client-uuid');
    });
  });

  describe('deleteProvisionedServer', () => {
    it('should delete a provisioned server and its client', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      provisioningService.deleteProvisionedServer.mockResolvedValue(undefined);

      await controller.deleteProvisionedServer('client-uuid', mockReq);

      expect(provisioningService.deleteProvisionedServer).toHaveBeenCalledWith('client-uuid', undefined);
    });

    it('should refuse plain workspace members (deleting the server deletes the workspace)', async () => {
      const mockReq = { apiKeyAuthenticated: false, user: { id: 'member-uuid', role: 'user' } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: 'owner-uuid' } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue({
        clientId: 'client-uuid',
        userId: 'member-uuid',
        role: 'user',
      } as any);

      await expect(controller.deleteProvisionedServer('client-uuid', mockReq)).rejects.toThrow(ForbiddenException);
      expect(provisioningService.deleteProvisionedServer).not.toHaveBeenCalled();
    });
  });
});
