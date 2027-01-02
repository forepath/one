import type { AdminFileManagerView, AdminFileVerifyVerdict } from '../constants/files.constants';

import type { StoredFileShas } from './stored-file.types';

export type AdminFileManagerEntryType = 'file' | 'directory';

export interface AdminFileSignature {
  status: 'signed' | 'pending';
  alg?: string;
  version?: string;
  value?: string;
  signedAt?: string;
  tenantId?: string;
}

/** A folder or a file in the file explorer. */
export interface AdminFileManagerEntry {
  name: string;
  path: string;
  type: AdminFileManagerEntryType;
  size?: number;
  contentType?: string;
  scope?: string;
  updatedAt?: string;
  id?: string;
  shas?: StoredFileShas;
  contentHashes?: { md5: string; sha1: string; sha256: string; sha512: string };
  byteSize?: number;
  signature?: AdminFileSignature;
}

export interface AdminFileManagerListParams {
  path?: string;
  view?: AdminFileManagerView;
  viewTenantId?: string;
}

export interface AdminFileManagerListResponse {
  path: string;
  view: AdminFileManagerView;
  viewTenantId?: string;
  entries: AdminFileManagerEntry[];
}

/** The registered file that an uploaded one was compared with. */
export interface AdminFileVerifyMatch {
  id: string;
  shas: StoredFileShas;
  tenantId: string;
  scope: string;
  storageKey: string;
  virtualPath: string;
  signature?: AdminFileSignature;
}

export interface AdminFileVerifyResponse {
  verdict: AdminFileVerifyVerdict;
  contentSha256?: string;
  match?: AdminFileVerifyMatch;
}
