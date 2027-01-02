import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type { CreateOpencodeLayerFileDto, OpencodeLayerFileListResponseDto } from '../dto/opencode-layer-file.dto';
import type { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import { OpencodeLayerFilesRepository } from '../repositories/opencode-layer-files.repository';
import type { OpencodeLayerOwner } from '../types/opencode-layer-files.types';
import { listDirectChildren } from '../utils/opencode-layer-file-entries.utils';
import {
  ancestorLayerPaths,
  inferLayerEntryKind,
  parentLayerPath,
  sanitizeLayerRelativePath,
  sha256Hex,
} from '../utils/opencode-layer-file-path.utils';

/** Files and folders of the layers in the database. Folders on the way to a file get rows of their own. */
@Injectable()
export class OpencodeLayerFileStorageService {
  constructor(private readonly files: OpencodeLayerFilesRepository) {}

  async list(owner: OpencodeLayerOwner, rawPath: string): Promise<OpencodeLayerFileListResponseDto> {
    const path = !rawPath || rawPath === '.' || rawPath === './' ? '.' : sanitizeLayerRelativePath(rawPath);
    const prefix = path === '.' ? '' : path === '/' ? '/' : `${path}/`;
    const rows = await this.files.listByPathPrefix(owner, prefix);

    if (path !== '.' && (await this.files.findByPath({ ...owner, path }))?.entryKind === 'file') {
      return { path, entries: [] };
    }

    return { path, entries: listDirectChildren(path, rows) };
  }

  async find(owner: OpencodeLayerOwner, path: string): Promise<OpencodeLayerFileEntity | null> {
    return await this.files.findByPath({ ...owner, path });
  }

  async getFile(owner: OpencodeLayerOwner, rawPath: string): Promise<OpencodeLayerFileEntity> {
    const path = sanitizeLayerRelativePath(rawPath);
    const file = await this.files.findByPath({ ...owner, path });

    if (!file || file.entryKind === 'directory') {
      throw new NotFoundException(`Layer file not found: ${path}`);
    }

    return file;
  }

  async create(owner: OpencodeLayerOwner, dto: CreateOpencodeLayerFileDto): Promise<OpencodeLayerFileEntity> {
    const path = sanitizeLayerRelativePath(dto.path);
    const entryKind =
      dto.entryKind === 'directory' || dto.entryKind === 'file' ? dto.entryKind : inferLayerEntryKind(path);

    await this.createMissingAncestors(owner, path);

    if (await this.files.findByPath({ ...owner, path })) {
      throw new BadRequestException(`Path already exists: ${path}`);
    }

    const content = entryKind === 'directory' ? null : (dto.content ?? '');

    return await this.files.save(
      this.files.create({ ...owner, path, entryKind, content, contentSha: sha256Hex(content ?? '') }),
    );
  }

  /** Creates the file, or replaces its content. */
  async write(owner: OpencodeLayerOwner, rawPath: string, content: string): Promise<OpencodeLayerFileEntity> {
    const path = sanitizeLayerRelativePath(rawPath);

    await this.createMissingAncestors(owner, path);

    const contentSha = sha256Hex(content);
    const file = await this.files.findByPath({ ...owner, path });

    if (!file) {
      return await this.files.save(this.files.create({ ...owner, path, entryKind: 'file', content, contentSha }));
    }

    if (file.entryKind === 'directory') {
      throw new BadRequestException(`Cannot write content to directory: ${path}`);
    }

    file.content = content;
    file.contentSha = contentSha;

    return await this.files.save(file);
  }

  /** Removes the path with everything in it. Returns the removed path, or `null` when nothing was there. */
  async remove(owner: OpencodeLayerOwner, rawPath: string): Promise<string | null> {
    const path = sanitizeLayerRelativePath(rawPath);
    const file = await this.files.findByPath({ ...owner, path });

    if (!file) {
      return null;
    }

    const descendants = await this.files.listByPathPrefix(owner, `${path}/`);

    if (descendants.length) {
      await this.files.remove(descendants);
    }

    await this.files.remove(file);
    await this.removeEmptyAncestors(owner, path);

    return path;
  }

  private async createMissingAncestors(owner: OpencodeLayerOwner, path: string): Promise<void> {
    for (const ancestor of ancestorLayerPaths(path)) {
      if (ancestor === '/') {
        continue;
      }

      const existing = await this.files.findByPath({ ...owner, path: ancestor });

      if (existing?.entryKind === 'file') {
        throw new BadRequestException(`Cannot create under file path: ${ancestor}`);
      }

      if (!existing) {
        await this.files.save(
          this.files.create({
            ...owner,
            path: ancestor,
            entryKind: 'directory',
            content: null,
            contentSha: sha256Hex(''),
          }),
        );
      }
    }
  }

  /** Goes up from a removed path and stops at the first folder that still has something in it. */
  private async removeEmptyAncestors(owner: OpencodeLayerOwner, removedPath: string): Promise<void> {
    let current = parentLayerPath(removedPath);

    while (current && current !== '/') {
      if (await this.files.hasEntriesBelow({ ...owner, path: current })) {
        return;
      }

      const folder = await this.files.findByPath({ ...owner, path: current });

      if (folder?.entryKind !== 'directory') {
        return;
      }

      await this.files.remove(folder);
      current = parentLayerPath(current);
    }
  }
}
