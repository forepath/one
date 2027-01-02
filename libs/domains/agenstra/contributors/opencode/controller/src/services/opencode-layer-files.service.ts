import { CONFIGURATION_NOTICES, type ConfigurationNoticesApi } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import type {
  CreateOpencodeLayerFileDto,
  OpencodeLayerFileListResponseDto,
  OpencodeLayerFileResponseDto,
} from '../dto/opencode-layer-file.dto';
import type { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import type { OpencodeLayerFileEntryKind, OpencodeLayerOwner } from '../types/opencode-layer-files.types';
import { toLayerFileResponse, toLayerRootResponse } from '../utils/opencode-layer-file-entries.utils';
import {
  assertLayerPathAllowedForScope,
  inferLayerEntryKind,
  sanitizeLayerRelativePath,
} from '../utils/opencode-layer-file-path.utils';

import { OpencodeLayerFileStorageService } from './opencode-layer-file-storage.service';
import { OpencodeLayerFilesResetService } from './opencode-layer-files-reset.service';
import { OpencodeLayerFilesSyncService } from './opencode-layer-files-sync.service';

const GLOBAL_LAYER: OpencodeLayerOwner = { scope: 'global', clientId: null };

/** Files that administrators put into all environments, or into those of one workspace. */
@Injectable()
export class OpencodeLayerFilesService {
  constructor(
    private readonly storage: OpencodeLayerFileStorageService,
    private readonly sync: OpencodeLayerFilesSyncService,
    private readonly reset: OpencodeLayerFilesResetService,
    @Inject(CONFIGURATION_NOTICES) private readonly notices: ConfigurationNoticesApi,
  ) {}

  async listGlobal(path = '.'): Promise<OpencodeLayerFileListResponseDto> {
    return await this.storage.list(GLOBAL_LAYER, path);
  }

  async listWorkspace(clientId: string, path = '.'): Promise<OpencodeLayerFileListResponseDto> {
    return await this.storage.list(this.workspaceLayer(clientId), path);
  }

  async getGlobal(path: string): Promise<OpencodeLayerFileResponseDto> {
    return toLayerFileResponse(await this.storage.getFile(GLOBAL_LAYER, path));
  }

  async getWorkspace(clientId: string, path: string): Promise<OpencodeLayerFileResponseDto> {
    return toLayerFileResponse(await this.storage.getFile(this.workspaceLayer(clientId), path));
  }

  async createGlobal(dto: CreateOpencodeLayerFileDto): Promise<OpencodeLayerFileResponseDto> {
    return await this.announceAndEmit(await this.storage.create(GLOBAL_LAYER, dto));
  }

  async createWorkspace(clientId: string, dto: CreateOpencodeLayerFileDto): Promise<OpencodeLayerFileResponseDto> {
    assertLayerPathAllowedForScope('workspace', dto.path);

    return await this.announceAndEmit(await this.storage.create(this.workspaceLayer(clientId), dto));
  }

  async putGlobal(path: string, content: string): Promise<OpencodeLayerFileResponseDto> {
    return await this.announceAndEmit(await this.storage.write(GLOBAL_LAYER, path, content));
  }

  async putWorkspace(clientId: string, path: string, content: string): Promise<OpencodeLayerFileResponseDto> {
    assertLayerPathAllowedForScope('workspace', path);

    return await this.announceAndEmit(await this.storage.write(this.workspaceLayer(clientId), path, content));
  }

  /** Creates the path unless it exists, and clears it in the environments. Used when a path is opened the first time. */
  async ensureGlobal(path: string, entryKind?: OpencodeLayerFileEntryKind): Promise<OpencodeLayerFileResponseDto> {
    return await this.ensurePath(GLOBAL_LAYER, path, entryKind);
  }

  async ensureWorkspace(
    clientId: string,
    path: string,
    entryKind?: OpencodeLayerFileEntryKind,
  ): Promise<OpencodeLayerFileResponseDto> {
    if (!this.isLayerRoot(path)) {
      assertLayerPathAllowedForScope('workspace', path);
    }

    return await this.ensurePath(this.workspaceLayer(clientId), path, entryKind);
  }

  async deleteGlobal(path: string): Promise<void> {
    await this.removeAndAnnounce(GLOBAL_LAYER, path);
  }

  async deleteWorkspace(clientId: string, path: string): Promise<void> {
    await this.removeAndAnnounce(this.workspaceLayer(clientId), path);
  }

  private workspaceLayer(clientId: string): OpencodeLayerOwner {
    return { scope: 'workspace', clientId };
  }

  private isLayerRoot(path: string | undefined): boolean {
    return ['', '.', './'].includes(path?.trim() ?? '');
  }

  private async ensurePath(
    owner: OpencodeLayerOwner,
    rawPath: string,
    entryKind?: OpencodeLayerFileEntryKind,
  ): Promise<OpencodeLayerFileResponseDto> {
    if (this.isLayerRoot(rawPath)) {
      return toLayerRootResponse(owner.scope, owner.clientId);
    }

    const path = sanitizeLayerRelativePath(rawPath);
    const kind = entryKind ?? inferLayerEntryKind(path);
    const existing = await this.storage.find(owner, path);

    if (existing?.entryKind === 'directory' && kind === 'file') {
      throw new BadRequestException(`Path is a directory: ${path}`);
    }

    const response = toLayerFileResponse(existing ?? (await this.storage.create(owner, { path, entryKind: kind })));

    await this.reset.resetPath({ ...owner, path });

    return response;
  }

  private async announceAndEmit(file: OpencodeLayerFileEntity): Promise<OpencodeLayerFileResponseDto> {
    this.announceChange({ scope: file.scope, clientId: file.clientId ?? null }, file.path);
    await this.sync.emitToAllAgents(file);

    return toLayerFileResponse(file);
  }

  private async removeAndAnnounce(owner: OpencodeLayerOwner, path: string): Promise<void> {
    const removed = await this.storage.remove(owner, path);

    if (removed) {
      this.announceChange(owner, removed);
    }
  }

  /** Only the path, never the content. */
  private announceChange({ scope, clientId }: OpencodeLayerOwner, path: string): void {
    this.notices.publishAgentConfigUpdated({
      layer: scope,
      clientId,
      agentId: null,
      changedRoots: [],
      securityRootsChanged: [],
      locksChanged: false,
      secretKeysChanged: [],
      changedFiles: [path],
      updatedByUserId: null,
    });
  }
}
