import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';

import type { BackupTargetType } from '../types/backup-model.types';
import type { BackupSftpServer, BackupTargetConfig, BackupTargetConnection } from '../types/backup-targets.types';

import { quoteExact } from './scripts/backup-quote.utils';

/** Folder of all backup sets of a service below the target's own path. */
export function backupServiceFolder(subscriptionItemId: string): string {
  return `decabill-backups/${subscriptionItemId}`;
}

/** rclone location (`T:<path>`) of a folder on the target; the remote `T` is defined by {@link buildTargetEnv}. */
export function targetLocation(target: Pick<BackupTargetConnection, 'type' | 'config'>, folder: string): string {
  const base = stripTrailingSlashes(target.config.path ?? '');

  if (target.type === 's3') {
    return `T:${[target.config.bucket ?? '', base.replace(/^\/+/, ''), folder].filter(Boolean).join('/')}`;
  }

  return `T:${base ? `${base}/${folder}` : folder}`;
}

/**
 * Shell file with the target's credentials and the set password (`export NAME='value'`). It reaches the server over
 * stdin and only ever lies in the tmpfs folder of the run. `*_PLAIN` values are obscured for rclone on the server.
 */
export function buildTargetEnv(target: BackupTargetConnection, set?: { path: string; password: string }): string {
  const { config, credentials } = target;
  const env: Record<string, string | undefined> = { RCLONE_CONFIG: '/dev/null' };
  const remote = (name: string, value: string | number | boolean | undefined): void => {
    if (value !== undefined && value !== '') env[`RCLONE_CONFIG_T_${name}`] = String(value);
  };

  switch (target.type) {
    case 's3':
      remote('TYPE', 's3');
      remote('PROVIDER', config.endpoint ? 'Other' : 'AWS');
      remote('ACCESS_KEY_ID', config.accessKeyId);
      remote('SECRET_ACCESS_KEY', credentials.secretAccessKey);
      remote('ENDPOINT', config.endpoint);
      remote('REGION', config.region);
      remote('FORCE_PATH_STYLE', config.pathStyle ?? true);
      remote('NO_CHECK_BUCKET', true);
      break;
    case 'sftp':
      remote('TYPE', 'sftp');
      remote('HOST', config.host);
      remote('PORT', config.port ?? 22);
      remote('USER', config.username);
      remote('SHELL_TYPE', 'none');
      env['T_KEY'] = credentials.privateKey;
      env['T_KEY_PASS_PLAIN'] = credentials.privateKey ? credentials.passphrase : undefined;
      env['T_HOST'] = config.host;
      env['T_PORT'] = String(config.port ?? 22);
      env['T_HOST_KEYS'] = (config.hostKeys ?? []).join('\n');
      break;
    case 'ftp':
    case 'ftps':
      remote('TYPE', 'ftp');
      remote('HOST', config.host);
      remote('PORT', config.port ?? (target.type === 'ftps' && config.implicitTls ? 990 : 21));
      remote('USER', config.username);
      // Many FTP servers allow only a few connections per login.
      remote('CONCURRENCY', 4);

      if (target.type === 'ftps') remote(config.implicitTls ? 'TLS' : 'EXPLICIT_TLS', true);

      break;
    case 'webdav':
      remote('TYPE', 'webdav');
      remote('URL', config.url);
      remote('VENDOR', 'other');
      remote('USER', config.username);
      break;
  }

  env['T_PASS_PLAIN'] = target.type === 's3' ? undefined : credentials.password;

  if (set) {
    env['RESTIC_REPOSITORY'] = `rclone:${targetLocation(target, set.path)}`;
    env['RESTIC_PASSWORD'] = set.password;
  }

  return `${Object.entries(env)
    .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== '')
    .map(([name, value]) => `export ${name}=${quoteExact(value)}`)
    .join('\n')}\n`;
}

/** Login data or contents travel unencrypted to these targets (backups themselves are always encrypted). */
export function isUnencryptedTarget(type: BackupTargetType, config: BackupTargetConfig): boolean {
  return (
    type === 'ftp' ||
    (type === 'webdav' && /^http:/i.test(config.url ?? '')) ||
    (type === 's3' && /^http:/i.test(config.endpoint ?? ''))
  );
}

/** Where a target points to: a change needs the login data again. */
export function targetAddress(config: BackupTargetConfig): string {
  return JSON.stringify([config.host, config.port, config.endpoint, config.bucket, config.url, config.path]);
}

/** The server that the pinned host keys of an SFTP target belong to. */
export function sftpServer(config: BackupTargetConfig): BackupSftpServer {
  return { host: (config.host ?? '').toLowerCase(), port: config.port ?? 22 };
}

export function isSameSftpServer(a: BackupTargetConfig, b: BackupTargetConfig): boolean {
  const [first, second] = [sftpServer(a), sftpServer(b)];

  return first.host === second.host && first.port === second.port;
}
