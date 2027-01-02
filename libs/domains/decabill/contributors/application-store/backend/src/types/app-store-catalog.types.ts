import type { KeyObject } from 'node:crypto';

import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import type { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';

export interface TrustedKey {
  key: KeyObject;
  /** sha256 of the SPKI DER (hex). */
  fingerprint: string;
}

/**
 * Repository URLs of the store: https (always), `git@host:path` / `ssh://git@host/path` (SSH, with an SSH key), and
 * plain http only in development (`BILLING_APP_STORE_ALLOW_INSECURE_SOURCES`). No credentials in URLs, no local
 * paths, no other transports (`file://`, `ext::` and friends are refused).
 */
export interface RepositorySource {
  transport: 'ssh' | 'https' | 'http';
  url: string;
  host: string;
  port: number | null;
}

/** Files of a fetched repository (relative POSIX paths); only regular files, symlinks are refused. */
export interface FetchedRepository {
  files: Map<string, Buffer>;
  commit: string;
  transport: 'ssh' | 'https' | 'http';
}

export interface RepositorySyncResult {
  status: AppStoreRepositoryEntity['status'];
  error: string | null;
  apps: number;
  versions: number;
  installable: number;
}

export type TemplateVersionSummary = Pick<
  AppStoreTemplateVersionEntity,
  'id' | 'repositoryId' | 'app' | 'version' | 'installable' | 'lint' | 'manifest'
>;
