export interface RegisterStoredFileInput {
  tenantId: string;
  /** Kind of file, a value of `FileStorageScope`. */
  scope: string;
  storageKey: string;
  content: Uint8Array;
}

export interface StoredFileShas {
  /** Document id that is printed on documents (7 characters). */
  short: string;
  long: string;
}

export interface ReservedStoredFile {
  id: string;
  shas: StoredFileShas;
}

/** A registered file, without its content. */
export interface StoredFileRecord extends ReservedStoredFile {
  readonly tenantId: string;
  readonly scope: string;
  readonly storageKey: string;
  /** `null` while the file is only reserved. */
  readonly contentSha256: string | null;
  readonly signed: boolean;
  readonly createdAt: Date;
}
