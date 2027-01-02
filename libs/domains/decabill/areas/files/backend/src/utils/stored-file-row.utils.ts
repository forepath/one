import type { StoredFileRecord, StoredFileShas } from '@decabill/files-api';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import type { StoredFileSignatureEnvelopeParts } from '../types/stored-file.types';

import { computeStoredFileContentHashes, deriveStoredFileLongSha, shortShaFromLong } from './stored-file-hash.utils';

export function normalizeStorageKey(storageKey: string): string {
  return storageKey.replace(/\\/g, '/');
}

/** Identifies a file among all scopes. */
export function storedFileKey(scope: string, storageKey: string): string {
  return `${scope}::${normalizeStorageKey(storageKey)}`;
}

export function toStoredFileShas({ id, longSha }: Pick<StoredFileEntity, 'id' | 'longSha'>): StoredFileShas {
  const long = longSha || deriveStoredFileLongSha(id);

  return { short: shortShaFromLong(long), long };
}

export function toStoredFileRecord(row: StoredFileEntity): StoredFileRecord {
  return {
    id: row.id,
    shas: toStoredFileShas(row),
    tenantId: row.tenantId,
    scope: row.scope,
    storageKey: row.storageKey,
    contentSha256: row.contentSha256 ?? null,
    signed: Boolean(row.signature),
    createdAt: row.createdAt,
  };
}

/** What the signature of an entry covers, or `null` while a hash is missing. */
export function toSignatureEnvelope(row: StoredFileEntity): StoredFileSignatureEnvelopeParts | null {
  const { contentMd5, contentSha1, contentSha256, contentSha512 } = row;

  if (!contentMd5 || !contentSha1 || !contentSha256 || !contentSha512) return null;

  return {
    tenantId: row.tenantId,
    scope: row.scope,
    storageKey: row.storageKey,
    contentMd5,
    contentSha1,
    contentSha256,
    contentSha512,
    byteSize: row.byteSize ?? '',
    registryFileId: row.id,
  };
}

/** Enters the hashes of the content into the entry. */
export function applyContentHashes(row: StoredFileEntity, content: Uint8Array): void {
  const hashes = computeStoredFileContentHashes(content);

  row.contentMd5 = hashes.md5;
  row.contentSha1 = hashes.sha1;
  row.contentSha256 = hashes.sha256;
  row.contentSha512 = hashes.sha512;
  row.byteSize = String(hashes.byteSize);
}
