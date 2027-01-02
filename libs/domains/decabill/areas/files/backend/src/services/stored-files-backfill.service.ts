import { type FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Logger } from '@nestjs/common';

import { StoredFilesRepository } from '../repositories/stored-files.repository';
import type { StoredFilesBackfillResult } from '../types/stored-file.types';
import { deriveStoredFileLongSha } from '../utils/stored-file-hash.utils';
import { applyContentHashes } from '../utils/stored-file-row.utils';

import { StoredFileSignaturesService } from './stored-file-signatures.service';

/** Adds hashes and signatures to files that were stored without them. */
@Injectable()
export class StoredFilesBackfillService {
  private readonly logger = new Logger(StoredFilesBackfillService.name);

  constructor(
    private readonly storedFiles: StoredFilesRepository,
    private readonly signatures: StoredFileSignaturesService,
    private readonly fileStorage: FileStorageService,
  ) {}

  async hasPendingFiles(): Promise<boolean> {
    return (await this.storedFiles.countPending()) > 0;
  }

  async completePage(offset: number, limit: number): Promise<StoredFilesBackfillResult> {
    const rows = await this.storedFiles.listPending(limit, offset);
    let processed = 0;

    for (const row of rows) {
      try {
        applyContentHashes(row, await this.fileStorage.readFile(row.scope as FileStorageScope, row.storageKey));
        row.longSha ||= deriveStoredFileLongSha(row.id);
        this.signatures.sign(row);
        await this.storedFiles.save(row);
        processed += 1;
      } catch (error) {
        this.logger.warn(
          `Stored file backfill failed for ${row.scope}/${row.storageKey}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return { processed, hasMore: rows.length === limit, nextOffset: offset + rows.length };
  }
}
