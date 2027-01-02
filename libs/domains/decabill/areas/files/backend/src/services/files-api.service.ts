import type { FilesApi, RegisterStoredFileInput, ReservedStoredFile, StoredFileRecord } from '@decabill/files-api';
import { Injectable } from '@nestjs/common';

import { StoredFilesRepository } from '../repositories/stored-files.repository';
import { toStoredFileRecord } from '../utils/stored-file-row.utils';

import { FileAuthenticityService } from './file-authenticity.service';
import { StoredFileRegistryService } from './stored-file-registry.service';
import { StoredFileSignaturesService } from './stored-file-signatures.service';

/** What other areas may do with stored files. */
@Injectable()
export class FilesApiService implements FilesApi {
  constructor(
    private readonly storedFiles: StoredFilesRepository,
    private readonly registry: StoredFileRegistryService,
    private readonly signatures: StoredFileSignaturesService,
    private readonly authenticity: FileAuthenticityService,
  ) {}

  isSigningEnabled(): boolean {
    return this.signatures.isEnabled();
  }

  async reserve(tenantId: string, scope: string, storageKey: string): Promise<ReservedStoredFile> {
    return await this.registry.reserve(tenantId, scope, storageKey);
  }

  async registerFromBuffer(input: RegisterStoredFileInput): Promise<StoredFileRecord> {
    return toStoredFileRecord(await this.registry.registerFromBuffer(input));
  }

  async findByScopeKey(scope: string, storageKey: string): Promise<StoredFileRecord | null> {
    const row = await this.registry.findByScopeKey(scope, storageKey);

    return row && toStoredFileRecord(row);
  }

  async findById(
    id: string,
    filter: { scopes: readonly string[]; tenantId?: string },
  ): Promise<StoredFileRecord | null> {
    const row = await this.storedFiles.findById(id, filter);

    return row && toStoredFileRecord(row);
  }

  async checkAuthenticity(
    tenantId: string,
    content: Uint8Array,
  ): Promise<{ contentSha256: string; file: StoredFileRecord | null }> {
    return await this.authenticity.checkContent(tenantId, content);
  }

  async listByDocumentId(tenantId: string, documentId: string): Promise<StoredFileRecord[]> {
    const rows = await this.registry.listByDocumentId(documentId);

    return rows.filter((row) => row.tenantId === tenantId).map(toStoredFileRecord);
  }

  async countPendingBackfill(): Promise<number> {
    return await this.storedFiles.countPending();
  }
}
