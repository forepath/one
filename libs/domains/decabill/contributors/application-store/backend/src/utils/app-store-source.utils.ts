import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import type { RepositorySource } from '../types/app-store-catalog.types';

const HTTPS_URL = /^(https?):\/\/([A-Za-z0-9.-]{1,253})(?::(\d{1,5}))?\/([A-Za-z0-9._~/-]{1,400})$/;
const SCP_URL = /^git@([A-Za-z0-9.-]{1,253}):([A-Za-z0-9._~][A-Za-z0-9._~/-]{0,400})$/;
const SSH_URL = /^ssh:\/\/git@([A-Za-z0-9.-]{1,253})(?::(\d{1,5}))?\/([A-Za-z0-9._~/-]{1,400})$/;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;

export function parseRepositoryUrl(raw: string, options: { allowInsecure: boolean }): RepositorySource | null {
  const url = raw.trim();

  if (url.length > 512 || url.includes('..')) return null;

  const https = HTTPS_URL.exec(url);

  if (https) {
    const transport = https[1] === 'http' ? 'http' : 'https';

    if (transport === 'http' && !options.allowInsecure) return null;

    return { transport, url, host: https[2]!.toLowerCase(), port: https[3] ? Number(https[3]) : null };
  }

  const scp = SCP_URL.exec(url);

  if (scp) return { transport: 'ssh', url, host: scp[1]!.toLowerCase(), port: null };

  const ssh = SSH_URL.exec(url);

  if (ssh) return { transport: 'ssh', url, host: ssh[1]!.toLowerCase(), port: ssh[2] ? Number(ssh[2]) : null };

  return null;
}

export function isValidRef(ref: string): boolean {
  return REF_PATTERN.test(ref) && !ref.includes('..') && !ref.endsWith('.lock') && !ref.includes('//');
}

/**
 * The fetch attempts for a URL: SSH first when an SSH key is configured, then https. An https URL of a known host
 * (GitHub, GitLab, Codeberg) gets its SSH counterpart and the other way round.
 */
export function fetchAttempts(source: RepositorySource, options: { hasSshKey: boolean }): RepositorySource[] {
  const attempts: RepositorySource[] = [];
  const path = (() => {
    if (source.transport === 'ssh') {
      return source.url.startsWith('ssh://')
        ? source.url.replace(/^ssh:\/\/git@[^/]+\//, '')
        : source.url.split(':')[1]!;
    }

    return source.url.replace(/^https?:\/\/[^/]+\//, '');
  })();
  const ssh: RepositorySource =
    source.transport === 'ssh'
      ? source
      : { transport: 'ssh', url: `git@${source.host}:${path}`, host: source.host, port: null };
  const https: RepositorySource =
    source.transport === 'ssh'
      ? { transport: 'https', url: `https://${source.host}/${path}`, host: source.host, port: null }
      : source;

  if (options.hasSshKey) attempts.push(ssh);

  // An https counterpart of an SSH URL is only derived for the default port (SSH and https hosts usually match).
  if (source.transport !== 'ssh' || source.port === null) attempts.push(https);

  return attempts;
}

/** Settings that need a new fetch when they change. */
export function sourceKeyOf(row: Pick<AppStoreRepositoryEntity, 'url' | 'ref' | 'publicKeys' | 'enabled'>): string {
  return JSON.stringify([row.url, row.ref, row.publicKeys.trim(), row.enabled]);
}
