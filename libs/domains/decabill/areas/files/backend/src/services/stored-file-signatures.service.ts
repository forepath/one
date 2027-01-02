import { type FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable } from '@nestjs/common';

import {
  STORED_FILE_SIGNATURE_ALG,
  STORED_FILE_SIGNATURE_VERSION,
  STORED_FILE_SIGNATURE_VERSION_V2,
} from '../constants/stored-file-signature.constants';
import type { StoredFileEntity } from '../entities/stored-file.entity';
import { computeStoredFileContentHashes } from '../utils/stored-file-hash.utils';
import { toSignatureEnvelope } from '../utils/stored-file-row.utils';
import {
  signStoredFileV1,
  signStoredFileV2,
  verifyStoredFileV1,
  verifyStoredFileV2,
} from '../utils/stored-file-signature.utils';

import { StoredFileSigningConfigService } from './stored-file-signing-config.service';

/** Signs the entries of the register and checks whether a file is still the one that was registered. */
@Injectable()
export class StoredFileSignaturesService {
  constructor(
    private readonly config: StoredFileSigningConfigService,
    private readonly fileStorage: FileStorageService,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.findSecret());
  }

  /** Signs an entry with all hashes. Without a key or hashes it stays as it is. */
  sign(row: StoredFileEntity): void {
    const secret = this.config.findSecret();
    const envelope = toSignatureEnvelope(row);

    if (!secret || !envelope || row.byteSize == null) return;

    const key = this.config.findCurrentKey();

    if (key) {
      row.signature = signStoredFileV2(key.secret, key.kid, envelope);
      row.signatureVersion = STORED_FILE_SIGNATURE_VERSION_V2;
      row.signatureKid = key.kid;
    } else {
      row.signature = signStoredFileV1(secret, envelope);
      row.signatureVersion = STORED_FILE_SIGNATURE_VERSION;
      row.signatureKid = null;
    }

    row.signatureAlg = STORED_FILE_SIGNATURE_ALG;
    row.signedAt = new Date();
  }

  /** Whether the signature fits the hashes of the entry. The file itself is not read. */
  hasValidSignature(row: StoredFileEntity): boolean {
    const envelope = toSignatureEnvelope(row);

    if (!this.isEnabled() || !row.signature || !envelope) return false;

    if (row.signatureVersion === STORED_FILE_SIGNATURE_VERSION_V2) {
      const key = row.signatureKid ? this.config.findKeyById(row.signatureKid) : null;

      return key ? verifyStoredFileV2(key.secret, key.kid, envelope, row.signature) : false;
    }

    const legacy = this.config.findLegacySecret();

    return legacy ? verifyStoredFileV1(legacy, envelope, row.signature) : false;
  }

  /** Whether the content is exactly what was registered and signed. Nothing is stored. */
  matchesContent(row: StoredFileEntity, content: Uint8Array): boolean {
    if (!this.isEnabled() || !row.signature || !row.contentMd5 || !row.contentSha256) return false;

    const hashes = computeStoredFileContentHashes(content);

    return (
      hashes.md5 === row.contentMd5 &&
      hashes.sha1 === row.contentSha1 &&
      hashes.sha256 === row.contentSha256 &&
      hashes.sha512 === row.contentSha512 &&
      String(hashes.byteSize) === String(row.byteSize ?? '') &&
      this.hasValidSignature(row)
    );
  }

  /** Like `matchesContent`, for the file in the storage. */
  async matchesStoredFile(row: StoredFileEntity): Promise<boolean> {
    if (!this.isEnabled() || !row.signature || !row.contentMd5 || !row.contentSha256) return false;

    return this.matchesContent(row, await this.fileStorage.readFile(row.scope as FileStorageScope, row.storageKey));
  }
}
