import type { BackupTargetType } from './backup-model.types';

/** Connection details without secrets; which fields apply depends on the target type. */
export interface BackupTargetConfig {
  host?: string;
  port?: number;
  username?: string;
  /** Folder on the target (S3: key prefix). */
  path?: string;
  /** S3: endpoint URL (empty: AWS), region, bucket and access key id. */
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  pathStyle?: boolean;
  /** WebDAV: base URL. */
  url?: string;
  /** SFTP: pinned host keys (`type base64`), one per line. */
  hostKeys?: string[];
  /** FTPS: implicit TLS (port 990) instead of explicit TLS. */
  implicitTls?: boolean;
}

export interface BackupTargetCredentials {
  password?: string;
  privateKey?: string;
  passphrase?: string;
  secretAccessKey?: string;
}

export interface BackupTargetConnection {
  type: BackupTargetType;
  config: BackupTargetConfig;
  credentials: BackupTargetCredentials;
}

/** The server of an SFTP target: pinned host keys belong to it, whatever the folder or login. */
export interface BackupSftpServer {
  host: string;
  port: number;
}
