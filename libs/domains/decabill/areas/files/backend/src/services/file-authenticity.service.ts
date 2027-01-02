import {
  AdminFileVerifyVerdict,
  type AdminFileVerifyResponse,
  FILE_VERIFY_MAX_BYTES,
  type StoredFileRecord,
} from '@decabill/files-api';
import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import { StoredFilesRepository } from '../repositories/stored-files.repository';
import type { UploadedVerifyDocument } from '../types/file-explorer.types';
import { toVerifyMatch } from '../utils/file-listing.utils';
import { computeStoredFileContentHashes } from '../utils/stored-file-hash.utils';
import { toStoredFileRecord } from '../utils/stored-file-row.utils';

import { FileViewService } from './file-view.service';
import { StoredFileSignaturesService } from './stored-file-signatures.service';

/** Checks whether a file comes from Decabill and is unchanged. The checked file is never stored. */
@Injectable()
export class FileAuthenticityService {
  constructor(
    private readonly storedFiles: StoredFilesRepository,
    private readonly signatures: StoredFileSignaturesService,
    private readonly views: FileViewService,
  ) {}

  /** For the file explorer, with the registered file and its place. */
  async verifyUploadedFile(document?: UploadedVerifyDocument): Promise<AdminFileVerifyResponse> {
    if (!this.signatures.isEnabled()) {
      return { verdict: AdminFileVerifyVerdict.SIGNING_DISABLED };
    }

    if (!document?.buffer?.length) {
      throw new BadRequestException('Document file is required');
    }

    if ((document.size ?? document.buffer.byteLength) > FILE_VERIFY_MAX_BYTES) {
      throw new PayloadTooLargeException('Document exceeds maximum size');
    }

    const { sha256: contentSha256 } = computeStoredFileContentHashes(document.buffer);
    const rows = this.views.filterReadable(await this.storedFiles.listByContentSha256(contentSha256));
    const authentic = this.findValid(rows, document.buffer);

    if (authentic) {
      return { verdict: AdminFileVerifyVerdict.AUTHENTIC, contentSha256, match: toVerifyMatch(authentic) };
    }

    return rows.length > 0
      ? { verdict: AdminFileVerifyVerdict.UNSIGNED, contentSha256, match: toVerifyMatch(rows[0]) }
      : { verdict: AdminFileVerifyVerdict.UNKNOWN, contentSha256 };
  }

  /** For other areas: the registered file of the tenant whose signature is valid for the content. */
  async checkContent(
    tenantId: string,
    content: Uint8Array,
  ): Promise<{ contentSha256: string; file: StoredFileRecord | null }> {
    const { sha256: contentSha256 } = computeStoredFileContentHashes(content);
    const rows = await this.storedFiles.listByContentSha256(contentSha256);
    const row = this.findValid(
      rows.filter((candidate) => candidate.tenantId === tenantId),
      content,
    );

    return { contentSha256, file: row && toStoredFileRecord(row) };
  }

  private findValid(rows: readonly StoredFileEntity[], content: Uint8Array): StoredFileEntity | null {
    return rows.find((row) => this.signatures.matchesContent(row, content)) ?? null;
  }
}
