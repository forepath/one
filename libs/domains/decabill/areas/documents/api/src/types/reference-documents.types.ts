import type { ReferenceDocumentOwner } from '../constants/reference-documents.constants';

/** Customers only reach documents of their own references, administrators and managers all of the tenant. */
export interface ReferenceDocumentAccess {
  userId?: string | null;
  isAdmin: boolean;
}

/** A file as it was uploaded. On the server `Content` is `Buffer`. */
export interface ReferenceDocumentUpload<Content extends Uint8Array = Uint8Array> {
  buffer: Content;
  originalname?: string;
  mimetype?: string;
  size?: number;
}

/** `Time` is a `Date` on the server and a string in the answers of the API. */
export interface ReferenceDocument<Time = string> {
  id: string;
  ownerType: ReferenceDocumentOwner;
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  uploadedByAdmin: boolean;
  /** Nothing final uses its owner yet. */
  deletable: boolean;
  createdAt: Time;
}

export interface ReferenceDocumentDownload<Content extends Uint8Array = Uint8Array> {
  meta: ReferenceDocument<Date>;
  buffer: Content;
}

/** The record that a reference document belongs to. */
export interface ReferenceDocumentOwnerRecord {
  /** The customer, `null` for documents of suppliers. */
  userId: string | null;
}

/** Answers for one kind of owner. Whoever keeps the records offers it. */
export interface ReferenceDocumentOwnerSource {
  readonly ownerType: ReferenceDocumentOwner;
  /** In the current tenant. Refuses the request (404) when the person may not see the record. */
  getOwner(ownerId: string, access: ReferenceDocumentAccess): Promise<ReferenceDocumentOwnerRecord>;
  /** Something final uses the record, so its documents have to stay. */
  isLocked(ownerId: string): Promise<boolean>;
}

export interface ReferenceDocumentOwnersApi {
  listOwnerSources(): readonly ReferenceDocumentOwnerSource[];
}
