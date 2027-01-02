import type { OpencodeLayerFileListEntryDto, OpencodeLayerFileResponseDto } from '../dto/opencode-layer-file.dto';
import type { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import type {
  OpencodeLayerFileEntryKind,
  OpencodeLayerFileScope,
  OpencodeLayerOwner,
} from '../types/opencode-layer-files.types';

import {
  ancestorLayerPaths,
  childSegmentUnder,
  sanitizeLayerRelativePath,
  sha256Hex,
  toEmittedLayerPath,
} from './opencode-layer-file-path.utils';

export function toLayerFileResponse(file: OpencodeLayerFileEntity): OpencodeLayerFileResponseDto {
  return {
    id: file.id,
    scope: file.scope,
    clientId: file.clientId ?? null,
    path: file.path,
    emittedPath: toEmittedLayerPath(file.scope, file.path),
    entryKind: file.entryKind ?? 'file',
    content: file.content ?? '',
    contentSha: file.contentSha,
    updatedAt: file.updatedAt,
  };
}

/** The top of a layer can be opened, but it is not stored. */
export function toLayerRootResponse(
  scope: OpencodeLayerFileScope,
  clientId: string | null,
): OpencodeLayerFileResponseDto {
  return {
    id: '',
    scope,
    clientId,
    path: '.',
    emittedPath: '.',
    entryKind: 'directory',
    content: '',
    contentSha: sha256Hex(''),
    updatedAt: new Date(0),
  };
}

/** Folders first, so that they exist before the files in them are written. */
export function orderForEmit(files: readonly OpencodeLayerFileEntity[]): OpencodeLayerFileEntity[] {
  return [...files].sort((a, b) => {
    if (a.entryKind !== b.entryKind) {
      return a.entryKind === 'directory' ? -1 : 1;
    }

    return a.path.length - b.path.length;
  });
}

/** What is directly in `root`. Folders without a row of their own follow from the paths of the files in them. */
export function listDirectChildren(
  root: string,
  rows: readonly Pick<OpencodeLayerFileEntity, 'path' | 'entryKind'>[],
): OpencodeLayerFileListEntryDto[] {
  const byName = new Map<string, OpencodeLayerFileListEntryDto>();

  for (const row of rows) {
    const segment = childSegmentUnder(root, row.path);

    if (!segment) {
      continue;
    }

    const rowPath = sanitizeLayerRelativePath(row.path);
    // At the top, `/tmp` in the container and `tmp` in the working directory are different folders.
    const topLevelPath = rowPath.startsWith('/') ? `/${segment}` : segment;
    const path = root === '.' ? topLevelPath : `${root.replace(/\/$/, '')}/${segment}`;
    const isFile = rowPath === sanitizeLayerRelativePath(path) && row.entryKind === 'file';
    const entryKind: OpencodeLayerFileEntryKind = isFile ? 'file' : 'directory';
    const existing = byName.get(segment);

    if (!existing || (existing.entryKind === 'file' && entryKind === 'directory')) {
      byName.set(segment, { name: segment, path, entryKind });
    }
  }

  return [...byName.values()].sort((a, b) => {
    if (a.entryKind !== b.entryKind) {
      return a.entryKind === 'directory' ? -1 : 1;
    }

    return a.name.localeCompare(b.name);
  });
}

export function appliesToClient(file: OpencodeLayerFileEntity, clientId: string): boolean {
  return file.scope === 'global' || file.clientId === clientId;
}

/** Paths that other layers than `owner` bring to the environments of a workspace, with the folders they are in. */
export function listPathsOfOtherLayers(
  files: readonly OpencodeLayerFileEntity[],
  owner: OpencodeLayerOwner,
  clientId: string,
): Set<string> {
  const paths = new Set<string>();

  for (const file of files) {
    if (!appliesToClient(file, clientId) || belongsToLayer(file, owner)) {
      continue;
    }

    paths.add(file.path);

    for (const ancestor of ancestorLayerPaths(file.path)) {
      if (ancestor !== '/') {
        paths.add(ancestor);
      }
    }
  }

  return paths;
}

/** Whether the path itself or something in it has to stay. */
export function containsProtectedPath(path: string, protectedPaths: ReadonlySet<string>): boolean {
  return protectedPaths.has(path) || [...protectedPaths].some((kept) => kept.startsWith(`${path}/`));
}

function belongsToLayer(file: OpencodeLayerFileEntity, owner: OpencodeLayerOwner): boolean {
  if (file.scope !== owner.scope) {
    return false;
  }

  return owner.scope === 'global' ? file.clientId == null : file.clientId === owner.clientId;
}
