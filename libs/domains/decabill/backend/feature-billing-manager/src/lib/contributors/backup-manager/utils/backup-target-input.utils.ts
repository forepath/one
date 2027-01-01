import { createHash } from 'node:crypto';

import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';
import { BadRequestException } from '@nestjs/common';

import type { BackupTargetType } from '../constants/backup-manager.constants';
import type { BackupTargetConfig, BackupTargetCredentials } from '../entities/backup-target.entity';

import { type BackupSftpServer, parseHostKeys } from './backup-parse.utils';

const HOST = /^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$|^[0-9A-Fa-f:]{2,45}$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

function fail(field: string, message: string): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', code: 'invalid_target', field, message });
}

function text(field: string, value: string | undefined, required = false): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) return required ? fail(field, `${field} is required`) : undefined;

  if (CONTROL.test(trimmed)) fail(field, `${field} contains invalid characters`);

  return trimmed;
}

function url(field: string, value: string | undefined, required: boolean): string | undefined {
  const trimmed = text(field, value, required);

  if (!trimmed) return undefined;

  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    return fail(field, `${field} is not a valid URL`);
  }

  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.hash) {
    fail(field, `${field} must be an http(s) URL without login data`);
  }

  return stripTrailingSlashes(trimmed);
}

function folder(value: string | undefined): string | undefined {
  const path = text('path', value)
    ?.replace(/\/{2,}/g, '/')
    .replace(/(.)\/$/, '$1');

  if (path?.split('/').some((segment) => segment === '..' || segment === '.')) {
    fail('path', 'path must not contain . or .. segments');
  }

  return path;
}

/** Keeps only the fields of the type, checks them and drops empty ones. */
export function normalizeTargetConfig(type: BackupTargetType, input: BackupTargetConfig): BackupTargetConfig {
  const path = folder(input.path);

  switch (type) {
    case 's3': {
      const endpoint = url('endpoint', input.endpoint, false);
      const bucket = text('bucket', input.bucket, true) as string;

      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,254}$/.test(bucket)) fail('bucket', 'bucket is not a valid bucket name');

      return compact({
        endpoint,
        region: text('region', input.region),
        bucket,
        accessKeyId: text('accessKeyId', input.accessKeyId, true),
        pathStyle: input.pathStyle ?? true,
        path,
      });
    }

    case 'webdav':
      return compact({ url: url('url', input.url, true), username: text('username', input.username), path });

    default: {
      const host = text('host', input.host, true) as string;

      if (!HOST.test(host)) fail('host', 'host is not a valid host name or address');

      return compact({
        host,
        port: input.port,
        username: text('username', input.username, true),
        path,
        ...(type === 'ftps' ? { implicitTls: input.implicitTls ?? false } : {}),
        ...(type === 'sftp' ? { hostKeys: pinnedHostKeys(input.hostKeys) } : {}),
      });
    }
  }
}

/** Merges new credentials into the stored ones (omitted values stay) and checks that a login is possible. */
export function normalizeTargetCredentials(
  type: BackupTargetType,
  input: BackupTargetCredentials,
  stored: BackupTargetCredentials = {},
): BackupTargetCredentials {
  const pick = (key: keyof BackupTargetCredentials) => {
    const value = input[key];

    if (value !== undefined && value !== '' && key !== 'privateKey' && CONTROL.test(value)) {
      fail(key, `${key} contains invalid characters`);
    }

    return value || stored[key];
  };

  switch (type) {
    case 's3': {
      const secretAccessKey = pick('secretAccessKey');

      return secretAccessKey ? { secretAccessKey } : fail('secretAccessKey', 'secretAccessKey is required');
    }

    case 'sftp': {
      // A new password replaces a stored key and the other way round.
      const base = input.password ? {} : input.privateKey ? {} : stored;
      const password = input.password ? pick('password') : base.password;
      const privateKey = (input.privateKey || base.privateKey)?.replace(/\r\n/g, '\n').trim();

      if (
        privateKey &&
        !/^-----BEGIN [A-Z ]*PRIVATE KEY-----\n[\s\S]+\n-----END [A-Z ]*PRIVATE KEY-----$/.test(privateKey)
      ) {
        fail('privateKey', 'privateKey must be a private key in PEM or OpenSSH format');
      }

      if (!password && !privateKey) fail('password', 'a password or a private key is required');

      const passphrase = privateKey ? input.passphrase || base.passphrase : undefined;

      return compact({ password, privateKey, passphrase });
    }

    case 'webdav':
      return compact({ password: pick('password') });

    default: {
      const password = pick('password');

      return password ? { password } : fail('password', 'password is required');
    }
  }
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

/** An entry that is no host key is refused: dropping it would pin whatever key the server shows first. */
function pinnedHostKeys(input: readonly string[] = []): string[] {
  const lines = input
    .flatMap((entry) => entry.split('\n'))
    .map((line) => line.trim().split(/\s+/).slice(0, 2).join(' '))
    .filter(Boolean);
  const keys = [...new Set(lines)];

  if (keys.length > 10 || parseHostKeys(keys.join('\n')).length !== keys.length) {
    fail('hostKeys', 'hostKeys must be lines with the type and the key, for example "ssh-ed25519 AAAA..."');
  }

  return keys;
}

export function hostKeyFingerprints(hostKeys: readonly string[] | undefined): string[] {
  return (hostKeys ?? []).map((line) => {
    const [type, key] = line.split(' ');
    const digest = createHash('sha256')
      .update(Buffer.from(key ?? '', 'base64'))
      .digest('base64')
      .replace(/=+$/, '');

    return `${type} SHA256:${digest}`;
  });
}

function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== '')) as T;
}
