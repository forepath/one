import { CreateFileDto, FileNodeDto, MoveFileDto } from '@forepath/agenstra/backend/feature-agent-manager';
import { ClientUsersRepository } from '@forepath/identity/backend';
import { BadRequestException, HttpStatus, StreamableFile } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';

import { ClientsRepository } from '../repositories/clients.repository';
import { ClientAgentFileSystemProxyService } from '../services/client-agent-file-system-proxy.service';

import { ClientAgentFilesController } from './client-agent-files.controller';

describe('ClientAgentFilesController', () => {
  let controller: ClientAgentFilesController;
  let fileSystemProxyService: jest.Mocked<ClientAgentFileSystemProxyService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  let clientUsersRepository: jest.Mocked<ClientUsersRepository>;
  const mockFileSystemProxyService = {
    probeFile: jest.fn(),
    readFile: jest.fn(),
    writeFile: jest.fn(),
    listDirectory: jest.fn(),
    createFileOrDirectory: jest.fn(),
    deleteFileOrDirectory: jest.fn(),
    moveFileOrDirectory: jest.fn(),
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
      controllers: [ClientAgentFilesController],
      providers: [
        {
          provide: ClientAgentFileSystemProxyService,
          useValue: mockFileSystemProxyService,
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

    controller = module.get<ClientAgentFilesController>(ClientAgentFilesController);
    fileSystemProxyService = module.get(ClientAgentFileSystemProxyService);
    clientsRepository = module.get(ClientsRepository);
    clientUsersRepository = module.get(ClientUsersRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('readFile', () => {
    function createMockResponse(): Response {
      return {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
      } as unknown as Response;
    }

    it('should proxy read file request as StreamableFile', async () => {
      const mockFileBuffer = Buffer.from('Hello, World!', 'utf-8');
      const mockFileResult = {
        buffer: mockFileBuffer,
        fileType: 'text' as const,
        contentType: 'text/plain; charset=utf-8',
        status: 200,
        acceptRanges: 'bytes',
        size: mockFileBuffer.length,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;
      const res = createMockResponse();

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.readFile.mockResolvedValue(mockFileResult);

      const result = await controller.readFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        res,
        undefined,
        undefined,
        undefined,
        mockReq,
      );

      expect(result).toBeInstanceOf(StreamableFile);
      expect(fileSystemProxyService.readFile).toHaveBeenCalledWith('client-uuid', 'agent-uuid', 'test.txt', 'app', {
        range: undefined,
        download: false,
      });
      expect(res.setHeader).toHaveBeenCalledWith('Accept-Ranges', 'bytes');
      expect(res.setHeader).toHaveBeenCalledWith('X-File-Type', 'text');
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/plain; charset=utf-8');
    });

    it('should forward app context for file reads', async () => {
      const mockFileBuffer = Buffer.from('{}', 'utf-8');
      const mockFileResult = {
        buffer: mockFileBuffer,
        fileType: 'text' as const,
        contentType: 'application/json',
        status: 200,
        size: mockFileBuffer.length,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;
      const res = createMockResponse();

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.readFile.mockResolvedValue(mockFileResult);

      await controller.readFile('client-uuid', 'agent-uuid', 'cfg.json', res, undefined, 'app', undefined, mockReq);

      expect(fileSystemProxyService.readFile).toHaveBeenCalledWith('client-uuid', 'agent-uuid', 'cfg.json', 'app', {
        range: undefined,
        download: false,
      });
    });

    it('should forward Range and set 206 from proxy status', async () => {
      const mockFileBuffer = Buffer.from('Hello', 'utf-8');
      const mockFileResult = {
        buffer: mockFileBuffer,
        fileType: 'text' as const,
        contentType: 'text/plain; charset=utf-8',
        status: 206,
        contentRange: 'bytes 0-4/13',
        acceptRanges: 'bytes',
        size: 5,
      };
      const mockReq = { apiKeyAuthenticated: true } as any;
      const res = createMockResponse();

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.readFile.mockResolvedValue(mockFileResult);

      await controller.readFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        res,
        'bytes=0-4',
        undefined,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.readFile).toHaveBeenCalledWith('client-uuid', 'agent-uuid', 'test.txt', 'app', {
        range: 'bytes=0-4',
        download: false,
      });
      expect(res.status).toHaveBeenCalledWith(HttpStatus.PARTIAL_CONTENT);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Range', 'bytes 0-4/13');
    });
  });

  describe('writeFile', () => {
    it('should proxy write file request with raw body buffer', async () => {
      const body = Buffer.from('New content', 'utf-8');
      const mockReq = { apiKeyAuthenticated: true, body } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.writeFile.mockResolvedValue(undefined);

      await controller.writeFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        mockReq,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      );

      expect(fileSystemProxyService.writeFile).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        body,
        'app',
        {
          contentRange: undefined,
          uploadId: undefined,
          fileType: undefined,
          contentType: undefined,
        },
      );
    });

    it('should forward chunk upload headers', async () => {
      const body = Buffer.from('ab', 'utf-8');
      const mockReq = { apiKeyAuthenticated: true, body } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.writeFile.mockResolvedValue(undefined);

      await controller.writeFile(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        mockReq,
        undefined,
        'bytes 0-1/4',
        'upload-1',
        'binary',
        'application/octet-stream',
      );

      expect(fileSystemProxyService.writeFile).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'test.txt',
        body,
        'app',
        {
          contentRange: 'bytes 0-1/4',
          uploadId: 'upload-1',
          fileType: 'binary',
          contentType: 'application/octet-stream',
        },
      );
    });

    it('should reject non-buffer body', async () => {
      const mockReq = { apiKeyAuthenticated: true, body: { not: 'buffer' } } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.writeFile(
          'client-uuid',
          'agent-uuid',
          'test.txt',
          mockReq,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listDirectory', () => {
    it('should proxy list directory request', async () => {
      const mockFileNodes: FileNodeDto[] = [
        {
          name: 'file1.txt',
          type: 'file',
          path: 'file1.txt',
          size: 1024,
          modifiedAt: new Date('2024-01-01'),
        },
      ];
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.listDirectory.mockResolvedValue(mockFileNodes);

      const result = await controller.listDirectory('client-uuid', 'agent-uuid', 'test-dir', undefined, mockReq);

      expect(result).toEqual(mockFileNodes);
      expect(fileSystemProxyService.listDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'test-dir',
        'app',
        false,
      );
    });

    it('should use default path when not provided', async () => {
      const mockFileNodes: FileNodeDto[] = [];
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.listDirectory.mockResolvedValue(mockFileNodes);

      await controller.listDirectory('client-uuid', 'agent-uuid', undefined, undefined, mockReq);

      expect(fileSystemProxyService.listDirectory).toHaveBeenCalledWith('client-uuid', 'agent-uuid', '.', 'app', false);
    });
  });

  describe('createFileOrDirectory', () => {
    it('should proxy create file request', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.createFileOrDirectory.mockResolvedValue(undefined);

      await controller.createFileOrDirectory(
        'client-uuid',
        'agent-uuid',
        'new-file.txt',
        createDto,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.createFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'new-file.txt',
        createDto,
        'app',
      );
    });

    it('should proxy create directory request', async () => {
      const createDto: CreateFileDto = {
        type: 'directory',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.createFileOrDirectory.mockResolvedValue(undefined);

      await controller.createFileOrDirectory('client-uuid', 'agent-uuid', 'new-dir', createDto, undefined, mockReq);

      expect(fileSystemProxyService.createFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'new-dir',
        createDto,
        'app',
      );
    });

    it('should handle array path parameter', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.createFileOrDirectory.mockResolvedValue(undefined);

      await controller.createFileOrDirectory(
        'client-uuid',
        'agent-uuid',
        ['nested', 'path', 'file.txt'],
        createDto,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.createFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'nested/path/file.txt',
        createDto,
        'app',
      );
    });

    it('should throw BadRequestException when path is undefined', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.createFileOrDirectory('client-uuid', 'agent-uuid', undefined, createDto, undefined, mockReq),
      ).rejects.toThrow('File path is required');
    });

    it('should throw BadRequestException when path is an object', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.createFileOrDirectory(
          'client-uuid',
          'agent-uuid',
          { invalid: 'path' },
          createDto,
          undefined,
          mockReq,
        ),
      ).rejects.toThrow('File path must be a string or array, got object');
    });
  });

  describe('deleteFileOrDirectory', () => {
    it('should proxy delete file request', async () => {
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.deleteFileOrDirectory.mockResolvedValue(undefined);

      await controller.deleteFileOrDirectory('client-uuid', 'agent-uuid', 'file-to-delete.txt', undefined, mockReq);

      expect(fileSystemProxyService.deleteFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'file-to-delete.txt',
        'app',
      );
    });
  });

  describe('moveFileOrDirectory', () => {
    it('should proxy move file request', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.moveFileOrDirectory.mockResolvedValue(undefined);

      await controller.moveFileOrDirectory('client-uuid', 'agent-uuid', 'source-file.txt', moveDto, undefined, mockReq);

      expect(fileSystemProxyService.moveFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'source-file.txt',
        moveDto,
        'app',
      );
    });

    it('should handle array path parameter', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);
      fileSystemProxyService.moveFileOrDirectory.mockResolvedValue(undefined);

      await controller.moveFileOrDirectory(
        'client-uuid',
        'agent-uuid',
        ['nested', 'path', 'file.txt'],
        moveDto,
        undefined,
        mockReq,
      );

      expect(fileSystemProxyService.moveFileOrDirectory).toHaveBeenCalledWith(
        'client-uuid',
        'agent-uuid',
        'nested/path/file.txt',
        moveDto,
        'app',
      );
    });

    it('should throw BadRequestException when path is undefined', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.moveFileOrDirectory('client-uuid', 'agent-uuid', undefined, moveDto, undefined, mockReq),
      ).rejects.toThrow('File path is required');
    });

    it('should throw BadRequestException when path is an object', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.moveFileOrDirectory('client-uuid', 'agent-uuid', { invalid: 'path' }, moveDto, undefined, mockReq),
      ).rejects.toThrow('File path must be a string or array, got object');
    });

    it('should throw BadRequestException when destination is missing', async () => {
      const moveDto: MoveFileDto = {
        destination: '',
      };
      const mockReq = { apiKeyAuthenticated: true } as any;

      clientsRepository.findById.mockResolvedValue({ id: 'client-uuid', userId: null } as any);
      clientUsersRepository.findUserClientAccess.mockResolvedValue(null);

      await expect(
        controller.moveFileOrDirectory('client-uuid', 'agent-uuid', 'source.txt', moveDto, undefined, mockReq),
      ).rejects.toThrow('Destination path is required');
    });
  });

  describe('headFile', () => {
    it('answers with the metadata of the file and without its content', async () => {
      const setHeader = jest.fn();

      mockClientsRepository.findById.mockResolvedValue({ id: 'test-uuid', userId: 'u1' });
      mockFileSystemProxyService.probeFile.mockResolvedValue({ fileType: 'image', contentType: 'image/png', size: 7 });
      await controller.headFile(
        'test-uuid',
        'agent-uuid',
        ['src', 'a.png'],
        { setHeader } as unknown as Response,
        undefined,
        { apiKeyAuthenticated: true } as any,
      );

      expect(mockFileSystemProxyService.probeFile).toHaveBeenCalledWith('test-uuid', 'agent-uuid', 'src/a.png', 'app');
      expect(setHeader.mock.calls).toEqual([
        ['Accept-Ranges', 'bytes'],
        ['X-File-Type', 'image'],
        ['Content-Type', 'image/png'],
        ['Content-Length', '7'],
      ]);
    });
  });
});
