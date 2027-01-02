import { AuthenticationType, ClientEntity } from '@forepath/identity/backend';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { ClientsRepository } from './clients.repository';

describe('ClientsRepository', () => {
  let repository: ClientsRepository;
  const mockClient: ClientEntity = {
    id: 'test-uuid',
    name: 'Test Client',
    description: 'Test Description',
    endpoint: 'https://example.com/api',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'test-api-key-123',
    oidcClientId: undefined,
    oidcClientSecret: undefined,
    oidcIssuer: undefined,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const mockTypeOrmRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    manager: { find: jest.fn() },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientsRepository,
        {
          provide: getRepositoryToken(ClientEntity),
          useValue: mockTypeOrmRepository,
        },
      ],
    }).compile();

    repository = module.get<ClientsRepository>(ClientsRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getById', () => {
    it('should return client when found', async () => {
      mockTypeOrmRepository.findOne.mockResolvedValue(mockClient);

      const result = await repository.getById('test-uuid');

      expect(result).toEqual(mockClient);
      expect(mockTypeOrmRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'test-uuid' },
      });
    });

    it('should throw NotFoundException when client not found', async () => {
      mockTypeOrmRepository.findOne.mockResolvedValue(null);

      await expect(repository.getById('non-existent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findById', () => {
    it('should return client when found', async () => {
      mockTypeOrmRepository.findOne.mockResolvedValue(mockClient);

      const result = await repository.findById('test-uuid');

      expect(result).toEqual(mockClient);
    });

    it('should return null when client not found', async () => {
      mockTypeOrmRepository.findOne.mockResolvedValue(null);

      const result = await repository.findById('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('findByName', () => {
    it('should return client when found', async () => {
      mockTypeOrmRepository.findOne.mockResolvedValue(mockClient);

      const result = await repository.findByName('Test Client');

      expect(result).toEqual(mockClient);
      expect(mockTypeOrmRepository.findOne).toHaveBeenCalledWith({
        where: { name: 'Test Client' },
      });
    });
  });

  describe('listPage', () => {
    it('should return array of clients with pagination', async () => {
      const clients = [mockClient];

      mockTypeOrmRepository.find.mockResolvedValue(clients);

      const result = await repository.listPage(10, 0);

      expect(result).toEqual(clients);
      expect(mockTypeOrmRepository.find).toHaveBeenCalledWith({
        take: 10,
        skip: 0,
        order: { createdAt: 'DESC' },
      });
    });

    it('should use default pagination values', async () => {
      const clients = [mockClient];

      mockTypeOrmRepository.find.mockResolvedValue(clients);

      await repository.listPage();

      expect(mockTypeOrmRepository.find).toHaveBeenCalledWith({
        take: 10,
        skip: 0,
        order: { createdAt: 'DESC' },
      });
    });
  });

  describe('count', () => {
    it('should return total count', async () => {
      mockTypeOrmRepository.count.mockResolvedValue(5);

      const result = await repository.count();

      expect(result).toBe(5);
    });
  });

  describe('listIds', () => {
    it('should return array of client IDs', async () => {
      mockTypeOrmRepository.find.mockResolvedValue([{ id: 'id-1' }, { id: 'id-2' }]);

      const result = await repository.listIds();

      expect(result).toEqual(['id-1', 'id-2']);
      expect(mockTypeOrmRepository.find).toHaveBeenCalledWith({ select: { id: true } });
    });

    it('should return empty array when no clients', async () => {
      mockTypeOrmRepository.find.mockResolvedValue([]);

      const result = await repository.listIds();

      expect(result).toEqual([]);
    });
  });

  describe('listEndpoints', () => {
    it('should return id and endpoint of every client', async () => {
      mockTypeOrmRepository.find.mockResolvedValue([{ id: 'id-1', endpoint: 'https://a.example.com' }]);

      const result = await repository.listEndpoints();

      expect(result).toEqual([{ id: 'id-1', endpoint: 'https://a.example.com' }]);
      expect(mockTypeOrmRepository.find).toHaveBeenCalledWith({ select: { id: true, endpoint: true } });
    });
  });

  describe('listIdsByCreatorId', () => {
    it('should return client IDs where user is creator', async () => {
      mockTypeOrmRepository.find.mockResolvedValue([{ id: 'client-a' }, { id: 'client-b' }]);

      const result = await repository.listIdsByCreatorId('user-123');

      expect(result).toEqual(['client-a', 'client-b']);
      expect(mockTypeOrmRepository.find).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        select: { id: true },
      });
    });

    it('should return empty array when user has no clients', async () => {
      mockTypeOrmRepository.find.mockResolvedValue([]);

      const result = await repository.listIdsByCreatorId('user-orphan');

      expect(result).toEqual([]);
    });
  });

  describe('create', () => {
    it('should create and save new client with API_KEY type', async () => {
      const createData = {
        name: 'New Client',
        description: 'New Description',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.API_KEY,
        apiKey: 'new-api-key',
      };
      const createdClient = { ...mockClient, ...createData };

      mockTypeOrmRepository.create.mockReturnValue(createdClient);
      mockTypeOrmRepository.save.mockResolvedValue(createdClient);

      const result = await repository.create(createData);

      expect(result).toEqual(createdClient);
      expect(mockTypeOrmRepository.create).toHaveBeenCalledWith(createData);
      expect(mockTypeOrmRepository.save).toHaveBeenCalledWith(createdClient);
    });

    it('should create and save new client with OIDC type', async () => {
      const createData = {
        name: 'New OIDC Client',
        description: 'New Description',
        endpoint: 'https://example.com/api',
        authenticationType: AuthenticationType.OIDC,
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        oidcIssuer: 'https://idp.example.com/realms/test',
      };
      const createdClient = {
        ...mockClient,
        ...createData,
        apiKey: undefined,
      };

      mockTypeOrmRepository.create.mockReturnValue(createdClient);
      mockTypeOrmRepository.save.mockResolvedValue(createdClient);

      const result = await repository.create(createData);

      expect(result).toEqual(createdClient);
      expect(mockTypeOrmRepository.create).toHaveBeenCalledWith(createData);
      expect(mockTypeOrmRepository.save).toHaveBeenCalledWith(createdClient);
    });
  });

  describe('update', () => {
    it('should update existing client', async () => {
      const updateData = { name: 'Updated Client' };
      const updatedClient = { ...mockClient, ...updateData };

      mockTypeOrmRepository.findOne.mockResolvedValue(mockClient);
      mockTypeOrmRepository.save.mockResolvedValue(updatedClient);

      const result = await repository.update('test-uuid', updateData);

      expect(result.name).toBe('Updated Client');
      expect(result.updatedAt).toBeInstanceOf(Date);
      expect(mockTypeOrmRepository.save).toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('should delete client', async () => {
      mockTypeOrmRepository.findOne.mockResolvedValue(mockClient);
      mockTypeOrmRepository.remove.mockResolvedValue(mockClient);

      await repository.delete('test-uuid');

      expect(mockTypeOrmRepository.remove).toHaveBeenCalledWith(mockClient);
    });
  });

  it('names the creator and the members of each workspace once', async () => {
    mockTypeOrmRepository.find.mockResolvedValue([{ id: 'w1', userId: 'creator' }, { id: 'w2' }]);
    mockTypeOrmRepository.manager.find.mockResolvedValue([
      { clientId: 'w1', userId: 'creator' },
      { clientId: 'w1', userId: 'member' },
      { clientId: 'w2', userId: 'other' },
    ]);

    await expect(repository.listReaders(['w1', 'w2', 'gone'])).resolves.toEqual(
      new Map([
        ['w1', ['creator', 'member']],
        ['w2', ['other']],
      ]),
    );
  });
});
