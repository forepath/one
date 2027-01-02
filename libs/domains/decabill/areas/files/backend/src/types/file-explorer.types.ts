import type { FileStorageScope } from '@forepath/shared/backend/util-file-storage';

export interface NormalizedAdminFilePath {
  path: string;
  parts: string[];
}

/** A stored file at its place in the file explorer. */
export interface ListedFile {
  virtualPath: string;
  scope: FileStorageScope;
  storageKey: string;
  updatedAt?: Date;
  ownerTenantId: string;
}

export interface FileDownload {
  buffer: Buffer;
  fileName: string;
  contentType?: string;
}

export interface UploadedVerifyDocument {
  buffer: Buffer;
  size?: number;
  originalname?: string;
  mimetype?: string;
}
