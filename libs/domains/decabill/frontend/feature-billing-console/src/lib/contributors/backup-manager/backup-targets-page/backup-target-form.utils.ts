import type {
  BackupTarget,
  BackupTargetConfig,
  BackupTargetCredentials,
  BackupTargetType,
} from '../backup-manager.types';

export interface BackupTargetForm {
  name: string;
  type: BackupTargetType;
  host: string;
  port: string | number;
  username: string;
  path: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  pathStyle: boolean;
  url: string;
  hostKeys: string;
  implicitTls: boolean;
  /** SFTP only. */
  login: 'password' | 'key';
  password: string;
  privateKey: string;
  passphrase: string;
  secretAccessKey: string;
  isDefault: boolean;
  userId: string;
}

/** Stored secrets are never part of the form: empty fields keep them. */
export function targetForm(target: BackupTarget | null): BackupTargetForm {
  const config = target?.config ?? {};

  return {
    name: target?.name ?? '',
    type: target?.type ?? 's3',
    host: config.host ?? '',
    port: config.port ?? '',
    username: config.username ?? '',
    path: config.path ?? '',
    endpoint: config.endpoint ?? '',
    region: config.region ?? '',
    bucket: config.bucket ?? '',
    accessKeyId: config.accessKeyId ?? '',
    pathStyle: config.pathStyle ?? true,
    url: config.url ?? '',
    hostKeys: (config.hostKeys ?? []).join('\n'),
    implicitTls: config.implicitTls ?? false,
    login: target?.storedCredentials.includes('privateKey') ? 'key' : 'password',
    password: '',
    privateKey: '',
    passphrase: '',
    secretAccessKey: '',
    isDefault: target?.isDefault ?? false,
    userId: target?.userId ?? '',
  };
}

export function targetConfig(form: BackupTargetForm): BackupTargetConfig {
  const path = form.path.trim();

  switch (form.type) {
    case 's3':
      return compact({
        endpoint: form.endpoint.trim(),
        region: form.region.trim(),
        bucket: form.bucket.trim(),
        accessKeyId: form.accessKeyId.trim(),
        pathStyle: form.pathStyle,
        path,
      });
    case 'webdav':
      return compact({ url: form.url.trim(), username: form.username.trim(), path });

    default: {
      const hostKeys = form.hostKeys
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      return compact({
        host: form.host.trim(),
        port: Number(form.port) || undefined,
        username: form.username.trim(),
        path,
        ...(form.type === 'ftps' ? { implicitTls: form.implicitTls } : {}),
        ...(form.type === 'sftp' ? { hostKeys } : {}),
      });
    }
  }
}

export function targetCredentials(form: BackupTargetForm): BackupTargetCredentials {
  if (form.type === 's3') return compact({ secretAccessKey: form.secretAccessKey });

  if (form.type === 'sftp' && form.login === 'key') {
    return compact({ privateKey: form.privateKey.trim(), passphrase: form.passphrase });
  }

  return compact({ password: form.password });
}

/** The required fields of the type are filled; `stored` secrets may stay empty. */
export function isTargetFormComplete(form: BackupTargetForm, stored: readonly string[]): boolean {
  if (!form.name.trim()) return false;

  switch (form.type) {
    case 's3':
      return !!(
        form.bucket.trim() &&
        form.accessKeyId.trim() &&
        (form.secretAccessKey || stored.includes('secretAccessKey'))
      );
    case 'webdav':
      return !!form.url.trim();

    default: {
      const key = form.type === 'sftp' && form.login === 'key';

      return !!(
        form.host.trim() &&
        form.username.trim() &&
        (key ? form.privateKey.trim() || stored.includes('privateKey') : form.password || stored.includes('password'))
      );
    }
  }
}

function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== '')) as T;
}
