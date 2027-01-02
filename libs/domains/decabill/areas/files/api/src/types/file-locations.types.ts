/** A file that an area has stored. */
export interface FileLocation {
  readonly tenantId: string;
  /** Kind of file, a value of `FileStorageScope`. */
  readonly scope: string;
  readonly storageKey: string;
  readonly updatedAt?: Date;
}

/** Files that areas list from their own tables, because older ones have no entry in the register. */
export interface FileLocationsApi {
  listFiles(tenantId: string): Promise<FileLocation[]>;
  /** Files that belong to all tenants together. `tenantId` is the tenant that created them. */
  listUnifiedFiles(): Promise<FileLocation[]>;
}
