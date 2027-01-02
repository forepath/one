import { CreateFileDto, FileNodeDto, MoveFileDto } from '@forepath/agenstra/backend/feature-agent-manager';
import { AuthenticationType, ClientEntity, OidcClientCredentialsService } from '@forepath/identity/backend';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import axios, { AxiosError } from 'axios';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { ClientsRepository } from '../repositories/clients.repository';

import { ClientAgentFileSystemProxyService } from './client-agent-file-system-proxy.service';

// Mock axios
jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('ClientAgentFileSystemProxyService', () => {
  let service: ClientAgentFileSystemProxyService;
  let oidcClientCredentials: jest.Mocked<OidcClientCredentialsService>;
  let clientsRepository: jest.Mocked<ClientsRepository>;
  const mockClientId = 'test-client-uuid';
  const mockAgentId = 'test-agent-uuid';
  const mockFilePath = 'test-file.txt';
  const mockDirectoryPath = 'test-directory';
  const mockClientEntity: ClientEntity = {
    id: mockClientId,
    name: 'Test Client',
    description: 'Test Description',
    endpoint: 'https://example.com/api',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'test-api-key',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  };
  const mockFileBuffer = Buffer.from('Hello, World!', 'utf-8');
  const mockFileNodes: FileNodeDto[] = [
    {
      name: 'file1.txt',
      type: 'file',
      path: 'file1.txt',
      size: 1024,
      modifiedAt: new Date('2024-01-01'),
    },
    {
      name: 'dir1',
      type: 'directory',
      path: 'dir1',
    },
  ];
  const mockOidcClientCredentials = {
    getAccessToken: jest.fn(),
  };
  const mockClientsRepository = {
    findByIdOrThrow: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentManagerClient,
        ClientAgentFileSystemProxyService,
        {
          provide: OidcClientCredentialsService,
          useValue: mockOidcClientCredentials,
        },
        {
          provide: ClientsRepository,
          useValue: mockClientsRepository,
        },
      ],
    }).compile();

    service = module.get<ClientAgentFileSystemProxyService>(ClientAgentFileSystemProxyService);
    oidcClientCredentials = module.get(OidcClientCredentialsService);
    clientsRepository = module.get(ClientsRepository);

    jest.clearAllMocks();
  });

  it('forwards explicit directory refresh to the manager', async () => {
    clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
    mockedAxios.request.mockResolvedValue({ status: 200, data: mockFileNodes, headers: {} });
    await service.listDirectory(mockClientId, mockAgentId, 'src', 'app', true);
    expect(mockedAxios.request).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', params: { path: 'src', refresh: 'true' } }),
    );
  });

  describe('readFile', () => {
    it('should proxy read file request successfully with API_KEY auth', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: mockFileBuffer.buffer.slice(
          mockFileBuffer.byteOffset,
          mockFileBuffer.byteOffset + mockFileBuffer.byteLength,
        ),
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'x-file-type': 'text',
          'accept-ranges': 'bytes',
          'content-length': String(mockFileBuffer.length),
        },
      } as any);

      const result = await service.readFile(mockClientId, mockAgentId, mockFilePath);

      expect(result.buffer.toString('utf-8')).toBe('Hello, World!');
      expect(result.fileType).toBe('text');
      expect(result.contentType).toBe('text/plain; charset=utf-8');
      expect(result.status).toBe(200);
      expect(result.acceptRanges).toBe('bytes');
      expect(result.size).toBe(mockFileBuffer.length);
      expect(clientsRepository.findByIdOrThrow).toHaveBeenCalledWith(mockClientId);
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'GET',
          responseType: 'arraybuffer',
          url: expect.stringContaining(`/api/agents/${mockAgentId}/files`),
          headers: expect.objectContaining({
            Authorization: 'Bearer test-api-key',
          }),
          params: undefined,
        }),
      );
    });

    it('should forward download on read', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: new ArrayBuffer(0),
        headers: {
          'content-type': 'application/octet-stream',
          'x-file-type': 'binary',
          'content-disposition': 'attachment; filename="test-file.txt"',
        },
      } as any);

      await service.readFile(mockClientId, mockAgentId, mockFilePath, 'app', { download: true });

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { download: 'true' },
        }),
      );
    });

    it('should forward Range header on read', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      const chunk = Buffer.from('Hello');

      mockedAxios.request.mockResolvedValue({
        status: 206,
        data: chunk,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'x-file-type': 'text',
          'content-range': 'bytes 0-4/13',
          'accept-ranges': 'bytes',
          'content-length': '5',
        },
      } as any);

      const result = await service.readFile(mockClientId, mockAgentId, mockFilePath, 'app', {
        range: 'bytes=0-4',
      });

      expect(result.status).toBe(206);
      expect(result.contentRange).toBe('bytes 0-4/13');
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Range: 'bytes=0-4',
          }),
        }),
      );
    });

    it('should forward 416 Range Not Satisfiable instead of mapping to 400', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 416,
        data: new ArrayBuffer(0),
        headers: {
          'content-type': 'audio/mpeg',
          'x-file-type': 'audio',
          'content-range': 'bytes */0',
          'accept-ranges': 'bytes',
        },
      } as any);

      const result = await service.readFile(mockClientId, mockAgentId, 'empty.mp3', 'app', {
        range: 'bytes=0-',
        download: true,
      });

      expect(result.status).toBe(416);
      expect(result.contentRange).toBe('bytes */0');
      expect(result.fileType).toBe('audio');
    });

    it('should probe file metadata via HEAD', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: new ArrayBuffer(0),
        headers: {
          'content-type': 'audio/mpeg',
          'x-file-type': 'audio',
          'content-length': '3304030',
          'accept-ranges': 'bytes',
        },
      } as any);

      const result = await service.probeFile(mockClientId, mockAgentId, 'track.mp3');

      expect(result).toEqual({
        fileType: 'audio',
        contentType: 'audio/mpeg',
        size: 3304030,
        acceptRanges: 'bytes',
      });
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'HEAD',
        }),
      );
    });

    it('should proxy read file request successfully with OIDC auth', async () => {
      const oidcClient = {
        ...mockClientEntity,
        authenticationType: AuthenticationType.OIDC,
        oidcIssuer: 'https://auth.example.com',
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        apiKey: undefined,
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(oidcClient);
      oidcClientCredentials.getAccessToken.mockResolvedValue('oidc-access-token');
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: mockFileBuffer,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'x-file-type': 'text',
        },
      } as any);

      const result = await service.readFile(mockClientId, mockAgentId, mockFilePath);

      expect(result.buffer.toString('utf-8')).toBe('Hello, World!');
      expect(oidcClientCredentials.getAccessToken).toHaveBeenCalledWith(
        expect.objectContaining({ clientId: 'oidc-client-id' }),
      );
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer oidc-access-token',
          }),
          params: undefined,
        }),
      );
    });

    it('should throw NotFoundException when client not found', async () => {
      clientsRepository.findByIdOrThrow.mockRejectedValue(new NotFoundException('Client not found'));

      await expect(service.readFile(mockClientId, mockAgentId, mockFilePath)).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when remote returns 404 with JSON body', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      const errorBody = Buffer.from(JSON.stringify({ message: 'File not found' }), 'utf-8');

      mockedAxios.request.mockResolvedValue({
        status: 404,
        data: errorBody,
        headers: { 'content-type': 'application/json' },
      } as any);

      await expect(service.readFile(mockClientId, mockAgentId, mockFilePath)).rejects.toThrow(NotFoundException);
    });

    it('should use generic error when remote 400 body is not JSON', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 400,
        data: Buffer.from('not-json'),
        headers: { 'content-type': 'application/octet-stream' },
      } as any);

      await expect(service.readFile(mockClientId, mockAgentId, mockFilePath)).rejects.toThrow(BadRequestException);
    });
  });

  describe('writeFile', () => {
    it('should proxy write file request with raw buffer', async () => {
      const body = Buffer.from('New content', 'utf-8');

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 204,
        data: new ArrayBuffer(0),
        headers: {},
      } as any);

      await service.writeFile(mockClientId, mockAgentId, mockFilePath, body);

      expect(clientsRepository.findByIdOrThrow).toHaveBeenCalledWith(mockClientId);
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          responseType: 'arraybuffer',
          url: expect.stringContaining(`/api/agents/${mockAgentId}/files`),
          data: body,
          params: undefined,
          headers: expect.objectContaining({
            'Content-Type': 'application/octet-stream',
          }),
        }),
      );
    });

    it('should forward chunk upload headers', async () => {
      const body = Buffer.from('ab', 'utf-8');

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({ status: 204, data: new ArrayBuffer(0), headers: {} } as any);

      await service.writeFile(mockClientId, mockAgentId, mockFilePath, body, 'app', {
        contentRange: 'bytes 0-1/4',
        uploadId: 'upload-1',
        fileType: 'binary',
        contentType: 'application/octet-stream',
      });

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          params: undefined,
          headers: expect.objectContaining({
            'Content-Range': 'bytes 0-1/4',
            'X-Upload-Id': 'upload-1',
            'X-File-Type': 'binary',
            'Content-Type': 'application/octet-stream',
          }),
        }),
      );
    });
  });

  describe('listDirectory', () => {
    it('should proxy list directory request successfully', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: mockFileNodes,
      } as any);

      const result = await service.listDirectory(mockClientId, mockAgentId, mockDirectoryPath);

      expect(result).toEqual(mockFileNodes);
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'GET',
          params: { path: mockDirectoryPath },
        }),
      );
    });

    it('should forward path on list', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: mockFileNodes,
      } as any);

      await service.listDirectory(mockClientId, mockAgentId, '.', 'app');

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { path: '.' },
        }),
      );
    });

    it('should use default path when not provided', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 200,
        data: mockFileNodes,
      } as any);

      await service.listDirectory(mockClientId, mockAgentId);

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'GET',
          params: undefined,
        }),
      );
    });
  });

  describe('createFileOrDirectory', () => {
    it('should proxy create file request successfully', async () => {
      const createDto: CreateFileDto = {
        type: 'file',
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 201,
        data: undefined,
      } as any);

      await service.createFileOrDirectory(mockClientId, mockAgentId, mockFilePath, createDto);

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          data: createDto,
        }),
      );
    });

    it('should proxy create directory request successfully', async () => {
      const createDto: CreateFileDto = {
        type: 'directory',
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 201,
        data: undefined,
      } as any);

      await service.createFileOrDirectory(mockClientId, mockAgentId, mockDirectoryPath, createDto);

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          data: createDto,
        }),
      );
    });
  });

  describe('deleteFileOrDirectory', () => {
    it('should proxy delete file request successfully', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 204,
        data: undefined,
      } as any);

      await service.deleteFileOrDirectory(mockClientId, mockAgentId, mockFilePath);

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'DELETE',
        }),
      );
    });
  });

  describe('moveFileOrDirectory', () => {
    it('should proxy move file request successfully with API_KEY auth', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 204,
        data: undefined,
      } as any);

      await service.moveFileOrDirectory(mockClientId, mockAgentId, mockFilePath, moveDto);

      expect(clientsRepository.findByIdOrThrow).toHaveBeenCalledWith(mockClientId);
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PATCH',
          url: expect.stringContaining(`/api/agents/${mockAgentId}/files`),
          data: moveDto,
          headers: expect.objectContaining({
            Authorization: 'Bearer test-api-key',
          }),
        }),
      );
    });

    it('should proxy move file request successfully with OIDC auth', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };
      const oidcClient = {
        ...mockClientEntity,
        authenticationType: AuthenticationType.OIDC,
        oidcIssuer: 'https://auth.example.com',
        oidcClientId: 'oidc-client-id',
        oidcClientSecret: 'oidc-client-secret',
        apiKey: undefined,
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(oidcClient);
      oidcClientCredentials.getAccessToken.mockResolvedValue('oidc-access-token');
      mockedAxios.request.mockResolvedValue({
        status: 204,
        data: undefined,
      } as any);

      await service.moveFileOrDirectory(mockClientId, mockAgentId, mockFilePath, moveDto);

      expect(oidcClientCredentials.getAccessToken).toHaveBeenCalledWith(
        expect.objectContaining({ clientId: 'oidc-client-id' }),
      );
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PATCH',
          headers: expect.objectContaining({
            Authorization: 'Bearer oidc-access-token',
          }),
        }),
      );
    });

    it('should throw NotFoundException when remote returns 404', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 404,
        data: { message: 'File not found' },
      } as any);

      await expect(service.moveFileOrDirectory(mockClientId, mockAgentId, mockFilePath, moveDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException when remote returns 400', async () => {
      const moveDto: MoveFileDto = {
        destination: 'new-location/file.txt',
      };

      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      mockedAxios.request.mockResolvedValue({
        status: 400,
        data: { message: 'Invalid path' },
      } as any);

      await expect(service.moveFileOrDirectory(mockClientId, mockAgentId, mockFilePath, moveDto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('error handling', () => {
    it('should handle axios network errors', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      const axiosError = {
        request: {},
        message: 'Network error',
      } as AxiosError;

      mockedAxios.request.mockRejectedValue(axiosError);

      await expect(service.readFile(mockClientId, mockAgentId, mockFilePath)).rejects.toThrow(BadRequestException);
    });

    it('should handle axios response errors', async () => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
      const axiosError = {
        response: {
          status: 500,
          data: { message: 'Internal server error' },
          headers: { 'content-type': 'application/json' },
        },
        message: 'Request failed',
      } as unknown as AxiosError;

      mockedAxios.request.mockRejectedValue(axiosError);

      await expect(service.readFile(mockClientId, mockAgentId, mockFilePath)).rejects.toThrow(BadRequestException);
    });
  });
  describe('system-files channel', () => {
    const systemPath = '/opt/agenstra/context/client/chat/owner/att-brief.pdf';
    const systemBaseUrl = `https://example.com/api/api/agents/${mockAgentId}/system-files`;

    beforeEach(() => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
    });

    it('writeSystemFile PUTs raw bytes to the system-files API with the encoded absolute path', async () => {
      mockedAxios.request.mockResolvedValue({ status: 204, data: new ArrayBuffer(0), headers: {} } as any);

      await service.writeSystemFile(mockClientId, mockAgentId, systemPath, mockFileBuffer, {
        contentType: 'application/pdf',
      });

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          url: `${systemBaseUrl}/${encodeURIComponent(systemPath)}`,
          data: mockFileBuffer,
          responseType: 'arraybuffer',
          headers: expect.objectContaining({
            Authorization: 'Bearer test-api-key',
            'Content-Type': 'application/pdf',
          }),
        }),
      );
    });

    it('createSystemFileOrDirectory POSTs to the system-files API', async () => {
      mockedAxios.request.mockResolvedValue({ status: 201, data: undefined } as any);

      await service.createSystemFileOrDirectory(mockClientId, mockAgentId, '/opt/skills', { type: 'directory' });

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          url: `${systemBaseUrl}/${encodeURIComponent('/opt/skills')}`,
          data: { type: 'directory' },
        }),
      );
    });

    it('deleteSystemFileOrDirectory DELETEs via the system-files API', async () => {
      mockedAxios.request.mockResolvedValue({ status: 204, data: undefined } as any);

      await service.deleteSystemFileOrDirectory(mockClientId, mockAgentId, '/opt/skills/a.md');

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'DELETE',
          url: `${systemBaseUrl}/${encodeURIComponent('/opt/skills/a.md')}`,
        }),
      );
    });

    it('listSystemDirectory GETs the system-files API with the path query', async () => {
      mockedAxios.request.mockResolvedValue({ status: 200, data: mockFileNodes, headers: {} } as any);

      await expect(service.listSystemDirectory(mockClientId, mockAgentId, '/opt/skills')).resolves.toEqual(
        mockFileNodes,
      );
      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'GET',
          url: systemBaseUrl,
          params: { path: '/opt/skills' },
        }),
      );
    });

    it('maps manager 400 responses (e.g. symlinked system path) to BadRequestException', async () => {
      mockedAxios.request.mockResolvedValue({
        status: 400,
        data: { message: 'System file paths must not traverse symbolic links' },
        headers: { 'content-type': 'application/json' },
      } as any);

      await expect(service.deleteSystemFileOrDirectory(mockClientId, mockAgentId, '/opt/skills')).rejects.toThrow(
        new BadRequestException('System file paths must not traverse symbolic links'),
      );
    });

    it('keeps user-facing file operations on the workspace-confined files API', async () => {
      mockedAxios.request.mockResolvedValue({ status: 204, data: new ArrayBuffer(0), headers: {} } as any);

      await service.writeFile(mockClientId, mockAgentId, mockFilePath, mockFileBuffer);

      const { url } = mockedAxios.request.mock.calls[0][0] as { url: string };

      expect(url).toContain(`/api/agents/${mockAgentId}/files/`);
      expect(url).not.toContain('system-files');
    });
  });

  describe('dot-segment paths', () => {
    beforeEach(() => {
      clientsRepository.findByIdOrThrow.mockResolvedValue(mockClientEntity);
    });

    it.each(['..', '.', ' .. ', ''])(
      'rejects %p before any request so URL normalization cannot reach other routes',
      async (path) => {
        await expect(service.deleteFileOrDirectory(mockClientId, mockAgentId, path)).rejects.toThrow(
          new BadRequestException('Invalid file path'),
        );
        await expect(service.readFile(mockClientId, mockAgentId, path)).rejects.toThrow(BadRequestException);
        await expect(service.deleteSystemFileOrDirectory(mockClientId, mockAgentId, path)).rejects.toThrow(
          BadRequestException,
        );
        expect(mockedAxios.request).not.toHaveBeenCalled();
      },
    );

    it('still encodes names containing dots as a single segment', async () => {
      mockedAxios.request.mockResolvedValue({ status: 204, data: undefined } as any);

      await service.deleteFileOrDirectory(mockClientId, mockAgentId, 'a/../b');

      expect(mockedAxios.request).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringContaining('/files/a%2F..%2Fb') }),
      );
    });
  });
});
