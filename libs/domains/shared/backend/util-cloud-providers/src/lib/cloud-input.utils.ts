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

export function isSshPublicKey(value: string | undefined): boolean {
  return value !== undefined && SSH_PUBLIC_KEY.test(value.trim());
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

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * The script as a small shell script that carries it compressed, unpacks it and runs it with the interpreter of its
 * first line. Needs nothing but script support in the provider's user data; `undefined` for anything but a script. The
 * unpacked file lives in `/run` (memory, readable by root only) and its exit code is passed on.
 */
export function toSelfExtractingScript(script: string, sshPublicKey?: string): string | undefined {
  if (!script.startsWith('#!')) {
    return undefined;
  }

  const key = sshPublicKey?.trim();
  const lines = ['#!/bin/bash', '# Compressed user data: unpacks the script below and runs it.', 'set -u -o pipefail'];

  if (key) {
    const quoted = shellSingleQuote(requirePattern(key, SSH_PUBLIC_KEY, 'SSH public key'));

    lines.push(
      'mkdir -p -m 700 /root/.ssh',
      `grep -qxF -- ${quoted} /root/.ssh/authorized_keys 2>/dev/null || printf '%s\\n' ${quoted} >> /root/.ssh/authorized_keys`,
      'chmod 600 /root/.ssh/authorized_keys',
      'if command -v restorecon >/dev/null 2>&1; then restorecon -R /root/.ssh || true; fi',
    );
  }

  lines.push(
    // mktemp creates the file for root only; the script itself keeps the usual umask.
    'user_data=$(mktemp /run/user-data.XXXXXXXX) || exit 1',
    `if ! base64 -d <<'USER_DATA' | gzip -dc > "$user_data"; then`,
    gzipSync(script, { level: 9 }).toString('base64'),
    'USER_DATA',
    '  rm -f "$user_data"',
    '  echo "The user data could not be unpacked" >&2',
    '  exit 1',
    'fi',
    // /run can be mounted noexec: the interpreter reads the file. Word splitting keeps its arguments.
    'IFS= read -r interpreter < "$user_data"',
    '${interpreter#\\#!} "$user_data"',
    'status=$?',
    'rm -f "$user_data"',
    'exit $status',
    '',
  );

  return lines.join('\n');
}

/**
 * Ways to send user data, tried in this order until one fits the provider's limit: unchanged, as a cloud-init message
 * with a compressed part, as a self-extracting script.
 */
export type UserDataFormat = 'plain' | 'message' | 'self-extracting';

export const USER_DATA_FORMATS: readonly UserDataFormat[] = ['plain', 'message', 'self-extracting'];

/**
 * User data for providers that take plain text: the first format that fits `maxBytes`. Without one, the smallest is
 * returned and the caller's check of the limit fails. Providers that only know scripts and `#cloud-config` leave out
 * the message.
 */
export function compactUserData(
  userData: string,
  maxBytes: number,
  formats: readonly UserDataFormat[] = USER_DATA_FORMATS,
): string {
  const sizeOf = (content: string) => Buffer.byteLength(content, 'utf8');

  if (/^(content-type|mime-version):/i.test(userData)) {
    return userData;
  }

  let smallest: string | undefined;

  for (const format of USER_DATA_FORMATS.filter((entry) => formats.includes(entry))) {
    const content =
      format === 'plain'
        ? userData
        : format === 'message'
          ? compressToMessage(userData)
          : toSelfExtractingScript(userData);

    if (content === undefined) {
      continue;
    }

    if (sizeOf(content) <= maxBytes) {
      return content;
    }

    if (smallest === undefined || sizeOf(content) < sizeOf(smallest)) {
      smallest = content;
    }
  }

  return smallest ?? userData;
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

    // Last resort: also a plain script for the provider, and it adds the root key itself.
    if (!fits(content)) {
      const script = Buffer.from(toSelfExtractingScript(userData, sshPublicKey) ?? '', 'utf8');

      content = script.length > 0 && fits(script) ? script : content;
    }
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
