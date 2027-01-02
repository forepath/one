import {
  ENVIRONMENT_FILES,
  type EnvironmentFileEntry,
  type EnvironmentFilesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { OpencodeLayerFilesRepository } from '../repositories/opencode-layer-files.repository';
import type { OpencodeLayerPath } from '../types/opencode-layer-files.types';
import {
  appliesToClient,
  containsProtectedPath,
  listPathsOfOtherLayers,
} from '../utils/opencode-layer-file-entries.utils';
import { joinLayerChildPath, sanitizeLayerRelativePath } from '../utils/opencode-layer-file-path.utils';

import { OpencodeLayerFilesSyncService } from './opencode-layer-files-sync.service';

/** Makes a path in the containers equal to the layers, so that nothing else is left in it. */
@Injectable()
export class OpencodeLayerFilesResetService {
  constructor(
    private readonly files: OpencodeLayerFilesRepository,
    private readonly sync: OpencodeLayerFilesSyncService,
    @Inject(ENVIRONMENT_FILES) private readonly environmentFiles: EnvironmentFilesApi,
  ) {}

  /** Clears the path in all environments of the layer, except for what other layers have there, and writes it again. */
  async resetPath({ path, ...owner }: OpencodeLayerPath): Promise<void> {
    const clientIds = await this.sync.listClientIds(owner);

    if (!clientIds.length) {
      return;
    }

    const files = await this.files.listAtOrBelowInAllLayers(path);

    for (const clientId of clientIds) {
      const agents = await this.sync.findAgents(clientId, 'layer reset');
      const protectedPaths = listPathsOfOtherLayers(files, owner, clientId);
      const applicable = files.filter((file) => appliesToClient(file, clientId));

      for (const agent of agents ?? []) {
        await this.clearPath(clientId, agent.id, path, protectedPaths);
        await this.sync.emitToAgent(applicable, clientId, agent.id);
      }
    }
  }

  private async clearPath(
    clientId: string,
    agentId: string,
    path: string,
    protectedPaths: ReadonlySet<string>,
  ): Promise<void> {
    if (protectedPaths.size === 0) {
      await this.deleteIfPresent(clientId, agentId, path);

      return;
    }

    const paths = [...new Set([path, ...(await this.listPathsBelow(clientId, agentId, path))])];
    const orphans = paths
      .filter((candidate) => !containsProtectedPath(candidate, protectedPaths))
      .sort((a, b) => b.length - a.length);

    for (const orphan of orphans) {
      await this.deleteIfPresent(clientId, agentId, orphan);
    }
  }

  private async deleteIfPresent(clientId: string, agentId: string, path: string): Promise<void> {
    try {
      await this.environmentFiles.deleteSystemFileOrDirectory(clientId, agentId, path);
    } catch {
      // Often the path does not exist in this environment yet.
    }
  }

  private async listPathsBelow(clientId: string, agentId: string, directory: string): Promise<string[]> {
    const paths: string[] = [];

    for (const entry of await this.listDirectory(clientId, agentId, directory)) {
      const path = entry.path?.trim()
        ? sanitizeLayerRelativePath(entry.path)
        : joinLayerChildPath(directory, entry.name);

      paths.push(path);

      if (entry.type === 'directory') {
        paths.push(...(await this.listPathsBelow(clientId, agentId, path)));
      }
    }

    return paths;
  }

  private async listDirectory(clientId: string, agentId: string, path: string): Promise<EnvironmentFileEntry[]> {
    try {
      return await this.environmentFiles.listSystemDirectory(clientId, agentId, path);
    } catch {
      return [];
    }
  }
}
