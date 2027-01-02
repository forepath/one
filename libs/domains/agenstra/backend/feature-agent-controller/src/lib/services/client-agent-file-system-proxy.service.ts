import {
  AGENT_MANAGER,
  type AgentManagerAnswer,
  type AgentManagerApi,
  type RelativeAgentManagerCall,
} from '@agenstra/workspaces-api';
import {
  CreateFileDto,
  FileNodeDto,
  MoveFileDto,
  type AgentFileManagerContext,
  type AgentFileType,
} from '@forepath/agenstra/backend/feature-agent-manager';
import { Inject, BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { AxiosResponseHeaders, RawAxiosResponseHeaders } from 'axios';

/**
 * Proxied binary file read result from a client's agent-manager.
 */
export interface ClientAgentFileProxyReadResult {
  buffer: Buffer;
  fileType: AgentFileType;
  contentType: string;
  status: number;
  contentRange?: string;
  contentDisposition?: string;
  acceptRanges?: string;
  size: number;
}

/**
 * Options for proxied file reads (Range / download disposition).
 */
export interface ClientAgentFileProxyReadOptions {
  range?: string;
  download?: boolean;
}

/**
 * Options for proxied file writes (chunked upload headers).
 */
export interface ClientAgentFileProxyWriteOptions {
  contentRange?: string;
  uploadId?: string;
  fileType?: string;
  contentType?: string;
}

/**
 * Agent-manager file API: `files` (user-facing, confined to the agent workspace) or
 * `system-files` (trusted controller-internal writers; may target paths outside the workspace).
 */
type AgentFilesApi = 'files' | 'system-files';

function getResponseHeader(
  headers: RawAxiosResponseHeaders | AxiosResponseHeaders | undefined,
  name: string,
): string | undefined {
  if (!headers) {
    return undefined;
  }

  if (typeof (headers as AxiosResponseHeaders).get === 'function') {
    const value = (headers as AxiosResponseHeaders).get(name);

    return value == null ? undefined : String(value);
  }

  const record = headers as Record<string, unknown>;
  const value = record[name.toLowerCase()] ?? record[name];

  if (value == null) {
    return undefined;
  }

  return Array.isArray(value) ? String(value[0]) : String(value);
}

/**
 * Encode a file path as a single URL path segment for the manager file APIs.
 * Dot segments (`.` / `..`) are rejected: URL normalization would resolve them against the route
 * (e.g. `.../files/..` → `/api/agents/:agentId/`) and reach unrelated manager endpoints.
 */
export function encodeAgentFilePath(filePath: string): string {
  const trimmed = typeof filePath === 'string' ? filePath.trim() : '';

  if (!trimmed || trimmed === '.' || trimmed === '..') {
    throw new BadRequestException('Invalid file path');
  }

  return encodeURIComponent(filePath);
}

function parseJsonErrorMessage(data: unknown): string | undefined {
  try {
    let parsed: unknown = data;

    if (typeof data === 'string') {
      parsed = JSON.parse(data);
    } else if (Buffer.isBuffer(data)) {
      parsed = JSON.parse(data.toString('utf-8'));
    } else if (data instanceof ArrayBuffer) {
      parsed = JSON.parse(Buffer.from(data).toString('utf-8'));
    } else if (ArrayBuffer.isView(data)) {
      parsed = JSON.parse(Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf-8'));
    }

    if (parsed && typeof parsed === 'object' && 'message' in parsed) {
      const message = (parsed as { message?: unknown }).message;

      return typeof message === 'string' ? message : undefined;
    }
  } catch {
    // Fall through to generic message
  }

  return undefined;
}

/**
 * Service for proxying agent file system requests to client endpoints.
 * Handles authentication (API key or OIDC client credentials token) and forwards file system requests to the client's agent-manager service.
 */
@Injectable()
export class ClientAgentFileSystemProxyService {
  private readonly logger = new Logger(ClientAgentFileSystemProxyService.name);

  constructor(@Inject(AGENT_MANAGER) private readonly manager: AgentManagerApi) {}

  /**
   * Ask the agent-manager to emit a workspace index rebuild signal (and ensure watcher).
   */
  async signalWorkspaceIndexRebuild(clientId: string, agentId: string, _req?: unknown): Promise<void> {
    await this.manager.request<void>(
      clientId,
      { method: 'POST', path: `/agents/${agentId}/workspace-index/rebuild-signal` },
      {
        logger: this.logger,
        refusalSubject: null,
        readMessage: (response) => this.extractErrorMessage(response.data, response.headers),
        // Controller can still rebuild by walking files without the manager signal.
        onFailure: ({ message }) =>
          this.logger.warn(`Workspace rebuild signal failed for agent ${agentId}: ${message}`),
      },
    );
  }

  private extractErrorMessage(
    data: unknown,
    headers: RawAxiosResponseHeaders | AxiosResponseHeaders | undefined,
  ): string {
    const contentType = getResponseHeader(headers, 'content-type')?.toLowerCase() ?? '';

    if (contentType.includes('application/json')) {
      return parseJsonErrorMessage(data) || 'Request failed';
    }

    // Binary / opaque error bodies must not be treated as JSON
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data) || Buffer.isBuffer(data)) {
      return 'Request failed';
    }

    return parseJsonErrorMessage(data) || 'Request failed';
  }

  private async makeRequest<T>(
    clientId: string,
    agentId: string,
    { url = '', ...call }: RelativeAgentManagerCall,
    api: AgentFilesApi = 'files',
  ): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      { ...call, path: `/agents/${agentId}/${api}${url}` },
      {
        logger: this.logger,
        announce: { subject: 'file system request', agentId },
        readMessage: (response) => this.extractErrorMessage(response.data, response.headers),
      },
    );
  }

  /** Bytes instead of JSON. The whole answer is returned, because callers pass on its status and headers. */
  private async makeBinaryRequest(
    clientId: string,
    agentId: string,
    { url = '', ...call }: RelativeAgentManagerCall,
    contentType = 'application/octet-stream',
    api: AgentFilesApi = 'files',
  ): Promise<AgentManagerAnswer<ArrayBuffer>> {
    return await this.manager.requestResponse<ArrayBuffer>(
      clientId,
      { ...call, path: `/agents/${agentId}/${api}${url}`, responseType: 'arraybuffer', contentType },
      {
        logger: this.logger,
        announce: { subject: 'binary file request', agentId },
        // A valid answer to a Range, for example for empty files.
        acceptedStatuses: [416],
        readMessage: (response) => this.extractErrorMessage(response.data, response.headers),
      },
    );
  }

  /**
   * Probe file metadata via HEAD (no body).
   */
  async probeFile(
    clientId: string,
    agentId: string,
    filePath: string,
    _context: AgentFileManagerContext = 'app',
  ): Promise<Pick<ClientAgentFileProxyReadResult, 'fileType' | 'contentType' | 'size' | 'acceptRanges'>> {
    const encodedPath = encodeAgentFilePath(filePath);
    const params: Record<string, string> = {};
    const response = await this.makeBinaryRequest(clientId, agentId, {
      method: 'HEAD',
      url: `/${encodedPath}`,
      params: Object.keys(params).length ? params : undefined,
    });
    const fileTypeHeader = getResponseHeader(response.headers, 'x-file-type');
    const contentTypeHeader = getResponseHeader(response.headers, 'content-type') || 'application/octet-stream';
    const contentLength = getResponseHeader(response.headers, 'content-length');
    const acceptRanges = getResponseHeader(response.headers, 'accept-ranges');
    const fileType: AgentFileType =
      fileTypeHeader === 'text' ||
      fileTypeHeader === 'binary' ||
      fileTypeHeader === 'pdf' ||
      fileTypeHeader === 'image' ||
      fileTypeHeader === 'video' ||
      fileTypeHeader === 'audio'
        ? fileTypeHeader
        : 'binary';

    return {
      fileType,
      contentType: contentTypeHeader,
      acceptRanges,
      size: contentLength ? Number(contentLength) : 0,
    };
  }

  /**
   * Read file content from agent container via client proxy as raw bytes.
   * Forwards Range and download query; returns buffer plus response metadata headers.
   */
  async readFile(
    clientId: string,
    agentId: string,
    filePath: string,
    _context: AgentFileManagerContext = 'app',
    options?: ClientAgentFileProxyReadOptions,
  ): Promise<ClientAgentFileProxyReadResult> {
    const encodedPath = encodeAgentFilePath(filePath);
    const params: Record<string, string> = {};

    if (options?.download) {
      params.download = 'true';
    }

    const headers: Record<string, string> = {};

    if (options?.range) {
      headers.Range = options.range;
    }

    const response = await this.makeBinaryRequest(clientId, agentId, {
      method: 'GET',
      url: `/${encodedPath}`,
      params: Object.keys(params).length ? params : undefined,
      headers: Object.keys(headers).length ? headers : undefined,
    });
    const buffer = Buffer.from(response.data);
    const contentTypeHeader = getResponseHeader(response.headers, 'content-type') || 'application/octet-stream';
    const fileTypeHeader = getResponseHeader(response.headers, 'x-file-type');
    const contentLength = getResponseHeader(response.headers, 'content-length');
    const contentRange = getResponseHeader(response.headers, 'content-range');
    const contentDisposition = getResponseHeader(response.headers, 'content-disposition');
    const acceptRanges = getResponseHeader(response.headers, 'accept-ranges');
    const fileType: AgentFileType =
      fileTypeHeader === 'text' ||
      fileTypeHeader === 'binary' ||
      fileTypeHeader === 'pdf' ||
      fileTypeHeader === 'image' ||
      fileTypeHeader === 'video' ||
      fileTypeHeader === 'audio'
        ? fileTypeHeader
        : 'binary';

    return {
      buffer,
      fileType,
      contentType: contentTypeHeader,
      status: response.status,
      contentRange,
      contentDisposition,
      acceptRanges,
      size: contentLength ? Number(contentLength) : buffer.length,
    };
  }

  /**
   * Write file content to agent container via client proxy as raw bytes.
   * Optional Content-Range + X-Upload-Id enable chunked uploads on the manager.
   */
  async writeFile(
    clientId: string,
    agentId: string,
    filePath: string,
    buffer: Buffer,
    _context: AgentFileManagerContext = 'app',
    options?: ClientAgentFileProxyWriteOptions,
  ): Promise<void> {
    const encodedPath = encodeAgentFilePath(filePath);
    const headers: Record<string, string> = {};

    if (options?.contentRange) {
      headers['Content-Range'] = options.contentRange;
    }

    if (options?.uploadId) {
      headers['X-Upload-Id'] = options.uploadId;
    }

    if (options?.fileType) {
      headers['X-File-Type'] = options.fileType;
    }

    await this.makeBinaryRequest(
      clientId,
      agentId,
      {
        method: 'PUT',
        url: `/${encodedPath}`,
        data: buffer,
        params: undefined,
        headers: Object.keys(headers).length ? headers : undefined,
      },
      options?.contentType || 'application/octet-stream',
    );
  }

  /**
   * List directory contents in agent container via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param path - Optional directory path (defaults to '.')
   * @returns Array of file nodes
   */
  async listDirectory(
    clientId: string,
    agentId: string,
    path?: string,
    _context: AgentFileManagerContext = 'app',
    refresh = false,
  ): Promise<FileNodeDto[]> {
    const params: Record<string, string> = {};

    if (path) {
      params.path = path;
    }

    if (refresh) {
      params.refresh = 'true';
    }

    return await this.makeRequest<FileNodeDto[]>(clientId, agentId, {
      method: 'GET',
      params: Object.keys(params).length ? params : undefined,
    });
  }

  /**
   * Create an empty file or directory in agent container via client proxy.
   * Write content separately via PUT raw bytes.
   */
  async createFileOrDirectory(
    clientId: string,
    agentId: string,
    filePath: string,
    createFileDto: CreateFileDto,
    _context: AgentFileManagerContext = 'app',
  ): Promise<void> {
    const encodedPath = encodeAgentFilePath(filePath);

    await this.makeRequest<void>(clientId, agentId, {
      method: 'POST',
      url: `/${encodedPath}`,
      data: createFileDto,
      params: undefined,
    });
  }

  /**
   * Delete a file or directory from agent container via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param filePath - The relative path to delete (from /app)
   */
  async deleteFileOrDirectory(
    clientId: string,
    agentId: string,
    filePath: string,
    _context: AgentFileManagerContext = 'app',
  ): Promise<void> {
    const encodedPath = encodeAgentFilePath(filePath);

    await this.makeRequest<void>(clientId, agentId, {
      method: 'DELETE',
      url: `/${encodedPath}`,
      params: undefined,
    });
  }

  /**
   * Move a file or directory in agent container via client proxy.
   * @param clientId - The UUID of the client
   * @param agentId - The UUID of the agent
   * @param sourcePath - The relative path to the source file/directory (from /app)
   * @param moveFileDto - The move operation data (destination path)
   */
  async moveFileOrDirectory(
    clientId: string,
    agentId: string,
    sourcePath: string,
    moveFileDto: MoveFileDto,
    _context: AgentFileManagerContext = 'app',
  ): Promise<void> {
    const encodedPath = encodeAgentFilePath(sourcePath);

    await this.makeRequest<void>(clientId, agentId, {
      method: 'PATCH',
      url: `/${encodedPath}`,
      data: moveFileDto,
      params: undefined,
    });
  }

  /**
   * Write a file through the manager's trusted `system-files` API.
   * Controller-internal only (files of contributors, context attachments) — never route user input here.
   * Absolute paths outside the agent workspace are written root-owned and read-only for the agent.
   */
  async writeSystemFile(
    clientId: string,
    agentId: string,
    filePath: string,
    buffer: Buffer,
    options?: Pick<ClientAgentFileProxyWriteOptions, 'contentType'>,
  ): Promise<void> {
    await this.makeBinaryRequest(
      clientId,
      agentId,
      {
        method: 'PUT',
        url: `/${encodeAgentFilePath(filePath)}`,
        data: buffer,
      },
      options?.contentType || 'application/octet-stream',
      'system-files',
    );
  }

  /**
   * Create an empty file or directory through the manager's trusted `system-files` API (controller-internal only).
   */
  async createSystemFileOrDirectory(
    clientId: string,
    agentId: string,
    filePath: string,
    createFileDto: CreateFileDto,
  ): Promise<void> {
    await this.makeRequest<void>(
      clientId,
      agentId,
      {
        method: 'POST',
        url: `/${encodeAgentFilePath(filePath)}`,
        data: createFileDto,
      },
      'system-files',
    );
  }

  /**
   * Delete a file or directory through the manager's trusted `system-files` API (controller-internal only).
   */
  async deleteSystemFileOrDirectory(clientId: string, agentId: string, filePath: string): Promise<void> {
    await this.makeRequest<void>(
      clientId,
      agentId,
      {
        method: 'DELETE',
        url: `/${encodeAgentFilePath(filePath)}`,
      },
      'system-files',
    );
  }

  /**
   * List a directory through the manager's trusted `system-files` API (controller-internal only).
   * Absolute requests yield absolute node paths.
   */
  async listSystemDirectory(clientId: string, agentId: string, path?: string): Promise<FileNodeDto[]> {
    return await this.makeRequest<FileNodeDto[]>(
      clientId,
      agentId,
      {
        method: 'GET',
        params: path ? { path } : undefined,
      },
      'system-files',
    );
  }
}
