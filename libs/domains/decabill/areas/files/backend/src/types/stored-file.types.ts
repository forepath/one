export interface StoredFileContentHashes {
  md5: string;
  sha1: string;
  sha256: string;
  sha512: string;
  byteSize: number;
}

export interface StoredFileSignatureEnvelopeParts {
  tenantId: string;
  scope: string;
  storageKey: string;
  contentMd5: string;
  contentSha1: string;
  contentSha256: string;
  contentSha512: string;
  byteSize: number | string;
  registryFileId: string;
}

/** One key of the key ring that signs stored files. */
export interface StoredFileSigningKey {
  kid: string;
  secret: string;
}

export interface StoredFilesBackfillResult {
  processed: number;
  hasMore: boolean;
  nextOffset: number;
}

export interface StoredFileScopeRenameSummary {
  moved: number;
  resigned: number;
  unverified: number;
  skipped: number;
}
