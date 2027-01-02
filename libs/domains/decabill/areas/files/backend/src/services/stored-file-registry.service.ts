import type { RegisterStoredFileInput, ReservedStoredFile } from '@decabill/files-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import { FILE_CREATED_EVENT } from '../events/files.events';
import { StoredFilesRepository } from '../repositories/stored-files.repository';
import { deriveStoredFileLongSha } from '../utils/stored-file-hash.utils';
import {
  applyContentHashes,
  normalizeStorageKey,
  storedFileKey,
  toStoredFileShas,
} from '../utils/stored-file-row.utils';

import { StoredFileSignaturesService } from './stored-file-signatures.service';

/** Registers stored files with their hashes and finds them again. */
@Injectable()
export class StoredFileRegistryService {
  constructor(
    private readonly storedFiles: StoredFilesRepository,
    private readonly signatures: StoredFileSignaturesService,
    @Inject(EVENTS) private readonly events: EventsApi,
  ) {}

  /** Creates or gets an entry, so that a document can show its own id before its content exists. */
  async reserve(tenantId: string, scope: string, storageKey: string): Promise<ReservedStoredFile> {
    const normalizedKey = normalizeStorageKey(storageKey);
    let row = await this.storedFiles.findByScopeKey(scope, normalizedKey);

    if (!row) {
      row = await this.storedFiles.create({ tenantId, scope, storageKey: normalizedKey });
      row.longSha = deriveStoredFileLongSha(row.id);
      row = await this.storedFiles.save(row);
    } else {
      row.tenantId = tenantId;

      if (!row.longSha) {
        row.longSha = deriveStoredFileLongSha(row.id);
        row = await this.storedFiles.save(row);
      }
    }

    return { id: row.id, shas: toStoredFileShas(row) };
  }

  async registerFromBuffer({ tenantId, scope, ...input }: RegisterStoredFileInput): Promise<StoredFileEntity> {
    const storageKey = normalizeStorageKey(input.storageKey);
    let row = await this.storedFiles.findByScopeKey(scope, storageKey);
    // New file = first content for the key: generated documents reserve their row (no content) before rendering.
    const created = !row?.contentSha256;

    row ??= await this.storedFiles.create({ tenantId, scope, storageKey });
    row.tenantId = tenantId;
    row.longSha ||= deriveStoredFileLongSha(row.id);
    applyContentHashes(row, input.content);
    this.signatures.sign(row);

    const saved = await this.storedFiles.save(row);

    // Re-registrations of the same key with content (regenerated documents) are not new files.
    if (created) this.publishCreated(saved);

    return saved;
  }

  async findByScopeKey(scope: string, storageKey: string): Promise<StoredFileEntity | null> {
    return await this.storedFiles.findByScopeKey(scope, normalizeStorageKey(storageKey));
  }

  /** By the id that is printed on documents (7 characters), or by the long one (40). */
  async listByDocumentId(documentId: string): Promise<StoredFileEntity[]> {
    const normalized = documentId.trim().toLowerCase();

    if (/^[a-f0-9]{40}$/.test(normalized)) return await this.storedFiles.listByLongSha(normalized);

    return /^[a-f0-9]{7}$/.test(normalized) ? await this.storedFiles.listByShortSha(normalized) : [];
  }

  /** The entries of these files, by `storedFileKey`. */
  async mapByKey(files: readonly { scope: string; storageKey: string }[]): Promise<Map<string, StoredFileEntity>> {
    if (files.length === 0) return new Map();

    const scopes = [...new Set(files.map(({ scope }) => scope))];
    const storageKeys = [...new Set(files.map(({ storageKey }) => normalizeStorageKey(storageKey)))];
    const rows = await this.storedFiles.listByKeys(scopes, storageKeys);

    return new Map(rows.map((row) => [storedFileKey(row.scope, row.storageKey), row]));
  }

  /** Never the storage key or the name of the file. */
  private publishCreated(file: StoredFileEntity): void {
    runWithTenantId(file.tenantId, () =>
      this.events.publish(FILE_CREATED_EVENT, {
        tenantId: file.tenantId,
        fileId: file.id,
        scope: file.scope,
        sha256: file.contentSha256 ?? null,
        byteSize: file.byteSize == null ? null : Number(file.byteSize),
      }),
    );
  }
}
