import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import { CloudProviderError } from './cloud-provider.error';

const SSH_PUBLIC_KEY = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)) [A-Za-z0-9+/]+={0,3}(?: [^\r\n"\\]*)?$/;

/** Every id that ends up in a URL or request passes a strict pattern first. */
export function requirePattern(value: unknown, pattern: RegExp, label: string): string {
  if (typeof value !== 'string' || value.length > 512 || !pattern.test(value)) {
    throw new CloudProviderError('invalid_input', `Invalid ${label}`);
  }

  return value;
}

/** Lower-case name of letters, digits and single hyphens, starting with a letter. */
export function toResourceName(name: string, maxLength: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, maxLength)
    .replace(/-+$/, '');

  return slug || 'server';
}

export function randomSuffix(): string {
  return randomBytes(5).toString('hex');
}

/**
 * cloud-init archive with several parts. It is JSON (valid YAML) and not a MIME message, because cloud-init garbles
 * non-ASCII characters in plain and gzip MIME parts.
 */
function buildUserDataArchive(contents: string[]): string {
  const entries = contents.map((content) => ({
    type: content.trimStart().startsWith('#cloud-config') ? 'text/cloud-config' : 'text/x-shellscript',
    content,
  }));
  // Control characters that JSON leaves alone and YAML refuses.
  const json = JSON.stringify(entries).replace(
    /[\u007f-\u009f\u2028\u2029\ufeff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );

  return `#cloud-config-archive\n${json}\n`;
}

/**
 * Adds root access for the key to the user data. Images of these providers block root or need an account-level key, so
 * the key travels as a cloud-config part next to the original user data.
 */
export function withRootSshKey(userData: string, sshPublicKey: string | undefined): string {
  const key = sshPublicKey?.trim();

  if (!key) {
    return userData;
  }

  requirePattern(key, SSH_PUBLIC_KEY, 'SSH public key');

  const cloudConfig = `#cloud-config\ndisable_root: false\nssh_authorized_keys:\n  - ${JSON.stringify(key)}\n`;

  return buildUserDataArchive([cloudConfig, ...(userData.trim() ? [userData] : [])]);
}

/** Plain ASCII cloud-init message with the user data as a gzip part, for providers that only deliver text. */
function compressToMessage(userData: string): string {
  const archive = userData.startsWith('#cloud-config-archive') ? userData : buildUserDataArchive([userData]);
  const boundary = `==cloud-init-${randomSuffix()}==`;

  return [
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    'MIME-Version: 1.0',
    '',
    `--${boundary}`,
    'Content-Type: application/gzip',
    'MIME-Version: 1.0',
    'Content-Transfer-Encoding: base64',
    '',
    gzipSync(archive, { level: 9 }).toString('base64'),
    `--${boundary}--`,
    '',
  ].join('\n');
}

/**
 * User data for providers that take plain text (Hetzner, DigitalOcean): unchanged while it fits `maxBytes`, otherwise as
 * a cloud-init message with a compressed part, which cloud-init unpacks on every datasource. The caller still checks the
 * limit on the result.
 */
export function compactUserData(userData: string, maxBytes: number): string {
  if (Buffer.byteLength(userData, 'utf8') <= maxBytes || /^(content-type|mime-version):/i.test(userData)) {
    return userData;
  }

  return compressToMessage(userData);
}

export interface UserDataLimits {
  /** Limit before base64 encoding. */
  raw?: number;
  /** Limit of the base64 text. */
  encoded?: number;
  /** The server receives the decoded bytes unchanged, so the whole user data can be gzip instead of a text message. */
  binary?: boolean;
}

/**
 * Base64 user data within the provider's limit; checked before anything is created. User data above the limit is
 * compressed (cloud-init unpacks it).
 */
export function encodeUserData(
  userData: string,
  sshPublicKey: string | undefined,
  provider: string,
  limits: UserDataLimits,
): string {
  const fits = (content: Buffer) =>
    content.length <= (limits.raw ?? Infinity) && content.toString('base64').length <= (limits.encoded ?? Infinity);
  const plain = withRootSshKey(userData, sshPublicKey);
  let content = Buffer.from(plain, 'utf8');

  if (!fits(content)) {
    content = limits.binary ? gzipSync(content, { level: 9 }) : Buffer.from(compressToMessage(plain), 'utf8');
  }

  if (limits.raw !== undefined && content.length > limits.raw) {
    throw new CloudProviderError(
      'invalid_input',
      `Compressed user data size (${content.length} bytes) exceeds the ${provider} limit of ${limits.raw} bytes`,
    );
  }

  const encoded = content.toString('base64');

  if (limits.encoded !== undefined && encoded.length > limits.encoded) {
    throw new CloudProviderError(
      'invalid_input',
      `Compressed and encoded user data size (${encoded.length} bytes) exceeds the ${provider} limit of ${limits.encoded} bytes`,
    );
  }

  return encoded;
}

export function roundPrice(value: number, decimals = 4): number {
  const factor = 10 ** decimals;

  return Math.round(value * factor) / factor;
}

/** Hours per month that providers with hourly prices use for monthly estimates. */
export const HOURS_PER_MONTH = 730;

/** System disk size used when a plan does not name one. */
export const DEFAULT_SYSTEM_DISK_GB = 32;

export function normalizeDiskSizeGb(value: unknown): number {
  const size = value === undefined || value === null || value === '' ? DEFAULT_SYSTEM_DISK_GB : Number(value);

  if (!Number.isInteger(size) || size < 10 || size > 4096) {
    throw new CloudProviderError('invalid_input', 'The system disk size must be between 10 and 4096 GB');
  }

  return size;
}

/** OpenSSH public key whose private half is thrown away immediately. */
export function throwawayPublicKey(): string {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const { e, n } = publicKey.export({ format: 'jwk' });
  const field = (value: Buffer) => {
    const length = Buffer.alloc(4);

    length.writeUInt32BE(value.length);

    return Buffer.concat([length, value]);
  };
  const integer = (value: string | undefined) => {
    const bytes = Buffer.from(value ?? '', 'base64url');

    return field((bytes[0] ?? 0) & 0x80 ? Buffer.concat([Buffer.from([0]), bytes]) : bytes);
  };

  return `ssh-rsa ${Buffer.concat([field(Buffer.from('ssh-rsa')), integer(e), integer(n)]).toString('base64')}`;
}
