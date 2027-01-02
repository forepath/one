import { WORKSPACES, type WorkspacesApi } from '@agenstra/workspaces-api';
import {
  CreateFileDto,
  FileNodeDto,
  MoveFileDto,
  parseAgentFileManagerContext,
  type AgentFileManagerContext,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  ClientUsersRepository,
  ensureClientAccess,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import {
  Inject,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Head,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { ClientAgentFileSystemProxyService } from '../services/client-agent-file-system-proxy.service';

/** Files in the container of an agent. */
@SignedIn()
@Controller('clients')
export class ClientAgentFilesController {
  constructor(
    private readonly clientAgentFileSystemProxyService: ClientAgentFileSystemProxyService,
    @Inject(WORKSPACES) private readonly clientsRepository: WorkspacesApi,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Probe file metadata via HEAD (type, content-type, size) without transferring the body.
   */
  @Head(':id/agents/:agentId/files/*path')
  @HttpCode(HttpStatus.OK)
  @RequireScopes('agent_files:read')
  async headFile(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('path') path: string | string[] | Record<string, unknown> | undefined,
    @Res({ passthrough: true }) res: Response,
    @Query('context') contextRaw?: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);
    let normalizedPath: string;

    if (typeof path === 'string') {
      normalizedPath = path;
    } else if (Array.isArray(path)) {
      normalizedPath = path.join('/');
    } else if (path && typeof path === 'object') {
      normalizedPath = '.';
    } else {
      normalizedPath = '.';
    }

    const result = await this.clientAgentFileSystemProxyService.probeFile(id, agentId, normalizedPath, context);

    if (result.acceptRanges) {
      res.setHeader('Accept-Ranges', result.acceptRanges);
    } else {
      res.setHeader('Accept-Ranges', 'bytes');
    }

    res.setHeader('X-File-Type', result.fileType);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Length', String(result.size));
  }

  /**
   * Read file content from agent container via client proxy as a binary stream.
   * Supports Range requests (206) and optional download disposition from the manager.
   */
  @Get(':id/agents/:agentId/files/*path')
  @RequireScopes('agent_files:read')
  async readFile(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('path') path: string | string[] | Record<string, unknown> | undefined,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') rangeHeader?: string,
    @Query('context') contextRaw?: string,
    @Query('download') download?: string,
    @Req() req?: RequestWithUser,
  ): Promise<StreamableFile> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);
    // Normalize path: wildcard parameters can be string, array, object, or undefined
    let normalizedPath: string;

    if (typeof path === 'string') {
      normalizedPath = path;
    } else if (Array.isArray(path)) {
      normalizedPath = path.join('/');
    } else if (path && typeof path === 'object') {
      // If it's an object, try to extract a meaningful path or use default
      normalizedPath = '.';
    } else {
      normalizedPath = '.';
    }

    const result = await this.clientAgentFileSystemProxyService.readFile(id, agentId, normalizedPath, context, {
      range: rangeHeader,
      download: download === 'true',
    });

    if (result.acceptRanges) {
      res.setHeader('Accept-Ranges', result.acceptRanges);
    }

    res.setHeader('X-File-Type', result.fileType);
    res.setHeader('Content-Type', result.contentType);

    if (result.contentDisposition) {
      res.setHeader('Content-Disposition', result.contentDisposition);
    }

    if (result.contentRange) {
      res.setHeader('Content-Range', result.contentRange);
    }

    res.setHeader('Content-Length', String(result.buffer.length));

    if (result.status === HttpStatus.PARTIAL_CONTENT) {
      res.status(HttpStatus.PARTIAL_CONTENT);
    } else if (result.status === HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE) {
      res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
    }

    return new StreamableFile(result.buffer);
  }

  /**
   * Write file content to agent container via client proxy from a raw body Buffer.
   * Optional Content-Range + X-Upload-Id enable chunked uploads on the manager.
   */
  @Put(':id/agents/:agentId/files/*path')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agent_files:write')
  async writeFile(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('path') path: string | string[] | Record<string, unknown> | undefined,
    @Req() req: RequestWithUser,
    @Query('context') contextRaw?: string,
    @Headers('content-range') contentRangeHeader?: string,
    @Headers('x-upload-id') uploadId?: string,
    @Headers('x-file-type') fileType?: string,
    @Headers('content-type') contentType?: string,
  ): Promise<void> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);
    // Normalize path: wildcard parameters can be string, array, object, or undefined
    let normalizedPath: string | undefined;

    if (typeof path === 'string') {
      normalizedPath = path;
    } else if (Array.isArray(path)) {
      normalizedPath = path.join('/');
    } else if (path && typeof path === 'object') {
      // If it's an object, we can't determine the path - throw error
      throw new BadRequestException('File path must be a string or array, got object');
    }

    if (!normalizedPath) {
      throw new BadRequestException('File path is required');
    }

    if (!Buffer.isBuffer(req.body)) {
      throw new BadRequestException('Expected raw binary body');
    }

    await this.clientAgentFileSystemProxyService.writeFile(id, agentId, normalizedPath, req.body, context, {
      contentRange: contentRangeHeader,
      uploadId,
      fileType,
      contentType: contentType?.split(';')[0]?.trim(),
    });
  }

  /**
   * List directory contents in agent container via client proxy.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param path - Optional directory path (defaults to '.')
   * @param req - The request object
   * @returns Array of file nodes
   */
  @Get(':id/agents/:agentId/files')
  @RequireScopes('agent_files:read')
  async listDirectory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Query('path') path?: string,
    @Query('context') contextRaw?: string,
    @Req() req?: RequestWithUser,
    @Query('refresh') refresh?: string,
  ): Promise<FileNodeDto[]> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);

    return await this.clientAgentFileSystemProxyService.listDirectory(
      id,
      agentId,
      path || '.',
      context,
      refresh === 'true',
    );
  }

  /**
   * Create a file or directory in agent container via client proxy.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param path - The file path (wildcard parameter for nested paths)
   * @param createFileDto - The file/directory creation data
   * @param req - The request object
   */
  @Post(':id/agents/:agentId/files/*path')
  @HttpCode(HttpStatus.CREATED)
  @RequireScopes('agent_files:write')
  async createFileOrDirectory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('path') path: string | string[] | Record<string, unknown> | undefined,
    @Body() createFileDto: CreateFileDto,
    @Query('context') contextRaw?: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);
    // Normalize path: wildcard parameters can be string, array, object, or undefined
    let normalizedPath: string | undefined;

    if (typeof path === 'string') {
      normalizedPath = path;
    } else if (Array.isArray(path)) {
      normalizedPath = path.join('/');
    } else if (path && typeof path === 'object') {
      // If it's an object, we can't determine the path - throw error
      throw new BadRequestException('File path must be a string or array, got object');
    }

    if (!normalizedPath) {
      throw new BadRequestException('File path is required');
    }

    await this.clientAgentFileSystemProxyService.createFileOrDirectory(
      id,
      agentId,
      normalizedPath,
      createFileDto,
      context,
    );
  }

  /**
   * Delete a file or directory from agent container via client proxy.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param path - The file path (wildcard parameter for nested paths)
   * @param req - The request object
   */
  @Delete(':id/agents/:agentId/files/*path')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agent_files:write')
  async deleteFileOrDirectory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('path') path: string | string[] | Record<string, unknown> | undefined,
    @Query('context') contextRaw?: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);
    // Normalize path: wildcard parameters can be string, array, object, or undefined
    let normalizedPath: string | undefined;

    if (typeof path === 'string') {
      normalizedPath = path;
    } else if (Array.isArray(path)) {
      normalizedPath = path.join('/');
    } else if (path && typeof path === 'object') {
      // If it's an object, we can't determine the path - throw error
      throw new BadRequestException('File path must be a string or array, got object');
    }

    if (!normalizedPath) {
      throw new BadRequestException('File path is required');
    }

    await this.clientAgentFileSystemProxyService.deleteFileOrDirectory(id, agentId, normalizedPath, context);
  }

  /**
   * Move a file or directory in agent container via client proxy.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param path - The source file path (wildcard parameter for nested paths)
   * @param moveFileDto - The move operation data (destination path)
   * @param req - The request object
   */
  @Patch(':id/agents/:agentId/files/*path')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('agent_files:write')
  async moveFileOrDirectory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('path') path: string | string[] | Record<string, unknown> | undefined,
    @Body() moveFileDto: MoveFileDto,
    @Query('context') contextRaw?: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const context = await this.authorizeFileProxyRequest(id, contextRaw, req);
    // Normalize path: wildcard parameters can be string, array, object, or undefined
    let normalizedPath: string | undefined;

    if (typeof path === 'string') {
      normalizedPath = path;
    } else if (Array.isArray(path)) {
      normalizedPath = path.join('/');
    } else if (path && typeof path === 'object') {
      // If it's an object, we can't determine the path - throw error
      throw new BadRequestException('File path must be a string or array, got object');
    }

    if (!normalizedPath) {
      throw new BadRequestException('File path is required');
    }

    if (!moveFileDto.destination) {
      throw new BadRequestException('Destination path is required');
    }

    await this.clientAgentFileSystemProxyService.moveFileOrDirectory(id, agentId, normalizedPath, moveFileDto, context);
  }

  /**
   * Authorize proxied file API access (workspace membership).
   */
  private async authorizeFileProxyRequest(
    clientId: string,
    contextRaw: string | undefined,
    req?: RequestWithUser,
  ): Promise<AgentFileManagerContext> {
    const context = parseAgentFileManagerContext(contextRaw);

    await ensureClientAccess(this.clientsRepository, this.clientUsersRepository, clientId, req);

    return context;
  }
}
