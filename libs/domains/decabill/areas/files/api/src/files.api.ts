import type { RegisterStoredFileInput, ReservedStoredFile, StoredFileRecord } from './types/stored-file.types';

/** The register of all stored files. Whoever stores a file writes its content first and registers it here afterwards. */
export interface FilesApi {
  /** Whether new files are signed. Without a key they are only registered. */
  isSigningEnabled(): boolean;
  /** Creates the entry before the content exists, so that a document can show its own document id. */
  reserve(tenantId: string, scope: string, storageKey: string): Promise<ReservedStoredFile>;
  /** Keeps the hashes of the content and signs them. The caller has stored the content before. */
  registerFromBuffer(input: RegisterStoredFileInput): Promise<StoredFileRecord>;
  findByScopeKey(scope: string, storageKey: string): Promise<StoredFileRecord | null>;
  /** Without `tenantId` in every tenant: then the caller checks who may see the file. */
  findById(id: string, filter: { scopes: readonly string[]; tenantId?: string }): Promise<StoredFileRecord | null>;
  /** Hash of the content, and the registered file of the tenant whose signature is valid for it. */
  checkAuthenticity(
    tenantId: string,
    content: Uint8Array,
  ): Promise<{ contentSha256: string; file: StoredFileRecord | null }>;
  /** 7 or 40 hexadecimal characters. A short id can belong to several files. */
  listByDocumentId(tenantId: string, documentId: string): Promise<StoredFileRecord[]>;
  /** Files whose hashes or signature are still missing. */
  countPendingBackfill(): Promise<number>;
}
