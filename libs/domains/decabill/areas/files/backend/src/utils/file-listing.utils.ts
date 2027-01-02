import {
  type AdminFileManagerEntry,
  AdminFileManagerView,
  type AdminFileSignature,
  type AdminFileVerifyMatch,
  type FileLocation,
} from '@decabill/files-api';
import { FILE_STORAGE_SCOPE_SEGMENTS, type FileStorageScope } from '@forepath/shared/backend/util-file-storage';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import type { ListedFile, NormalizedAdminFilePath } from '../types/file-explorer.types';

import {
  buildTenantVirtualPath,
  buildUnifiedVirtualPath,
  guessContentType,
  resolveScopeFromPathParts,
  structuralChildrenForPath,
} from './file-explorer-path.utils';
import { normalizeStorageKey, storedFileKey, toStoredFileShas } from './stored-file-row.utils';

const folderOf = (scope: string): string => FILE_STORAGE_SCOPE_SEGMENTS[scope as FileStorageScope] ?? scope;

/** Path of a file within its tenant, such as `customer/invoices/2026/a.pdf`. */
export function toTenantPath({ scope, storageKey }: { scope: string; storageKey: string }): string {
  return buildTenantVirtualPath(folderOf(scope), storageKey);
}

/** With a `folder`, the file is below it. That is how the view of all tenants keeps them apart. */
export function toListedFile(file: FileLocation, folder?: string): ListedFile {
  const storageKey = normalizeStorageKey(file.storageKey);

  return {
    virtualPath: folder ? buildUnifiedVirtualPath(folder, folderOf(file.scope), storageKey) : toTenantPath(file),
    scope: file.scope as FileStorageScope,
    storageKey,
    updatedAt: file.updatedAt,
    ownerTenantId: file.tenantId,
  };
}

function toSignature(row: StoredFileEntity): AdminFileSignature {
  return row.signature
    ? {
        status: 'signed',
        alg: row.signatureAlg ?? undefined,
        version: row.signatureVersion ?? undefined,
        value: row.signature,
        signedAt: row.signedAt?.toISOString(),
        tenantId: row.tenantId,
      }
    : { status: 'pending' };
}

/** The registered file that a checked one was compared with. */
export function toVerifyMatch(row: StoredFileEntity): AdminFileVerifyMatch {
  return {
    id: row.id,
    shas: toStoredFileShas(row),
    tenantId: row.tenantId,
    scope: row.scope,
    storageKey: row.storageKey,
    virtualPath: toTenantPath(row),
    signature: toSignature(row),
  };
}

function toFileEntry(file: ListedFile, name: string, row: StoredFileEntity | undefined): AdminFileManagerEntry {
  const entry: AdminFileManagerEntry = {
    name,
    path: file.virtualPath,
    type: 'file',
    scope: file.scope,
    contentType: guessContentType(name),
    updatedAt: file.updatedAt?.toISOString(),
  };

  if (!row) return { ...entry, signature: { status: 'pending' } };

  const byteSize = row.byteSize != null ? Number(row.byteSize) : undefined;
  const { contentMd5: md5, contentSha1: sha1, contentSha256: sha256, contentSha512: sha512 } = row;

  return {
    ...entry,
    id: row.id,
    shas: toStoredFileShas(row),
    byteSize,
    size: byteSize,
    ...(md5 && sha1 && sha256 && sha512 ? { contentHashes: { md5, sha1, sha256, sha512 } } : {}),
    signature: toSignature(row),
  };
}

/** Fixed folders, and in the view of all tenants one folder per tenant that has files. */
function listFixedFolders(
  files: readonly ListedFile[],
  { path, parts }: NormalizedAdminFilePath,
  view: AdminFileManagerView,
): Map<string, AdminFileManagerEntry> {
  const folders = new Map<string, AdminFileManagerEntry>();

  for (const name of structuralChildrenForPath(parts, view) ?? []) {
    folders.set(name, {
      name,
      path: path ? `${path}/${name}` : name,
      type: 'directory',
      scope: resolveScopeFromPathParts([...parts, name]) ?? undefined,
    });
  }

  if (parts.length === 0 && view === AdminFileManagerView.UNIFIED) {
    for (const { virtualPath } of files) {
      const [name] = virtualPath.split('/');

      if (name && !folders.has(name)) folders.set(name, { name, path: name, type: 'directory' });
    }
  }

  return folders;
}

/** What is directly in a folder: folders first, each group by name. `rows` are the entries by `storedFileKey`. */
export function listEntries(
  files: readonly ListedFile[],
  folder: NormalizedAdminFilePath,
  rows: ReadonlyMap<string, StoredFileEntity>,
  view: AdminFileManagerView,
): AdminFileManagerEntry[] {
  const { path, parts } = folder;
  const folders = listFixedFolders(files, folder, view);
  const entries: AdminFileManagerEntry[] = [];
  const prefix = path ? `${path}/` : '';

  for (const file of files) {
    // The root of a tenant only shows the fixed folders.
    if (!prefix && view === AdminFileManagerView.TENANT) break;

    if (!file.virtualPath.startsWith(prefix)) continue;

    const [name, ...rest] = file.virtualPath.slice(prefix.length).split('/');

    if (!name) continue;

    if (rest.length === 0) {
      entries.push(toFileEntry(file, name, rows.get(storedFileKey(file.scope, file.storageKey))));
    } else if (!folders.has(name)) {
      folders.set(name, {
        name,
        path: `${prefix}${name}`,
        type: 'directory',
        scope: resolveScopeFromPathParts([...parts, name]) ?? file.scope,
      });
    }
  }

  return [...folders.values(), ...entries].sort((a, b) =>
    a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1,
  );
}
