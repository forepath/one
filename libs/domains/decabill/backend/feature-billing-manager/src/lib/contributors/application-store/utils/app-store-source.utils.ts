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

/** Published SSH host keys of GitHub (https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints). */
export const KNOWN_HOSTS_GITHUB = [
  'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl',
  'github.com ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBEmKSENjQEezOmxkZMy7opKgwFB9nkt5YRrYMjNuG5N87uRgg6CLrbo5wAdT/y6v0mKV0U2w0WZ2YB/++Tpockg=',
  'github.com ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQCj7ndNxQowgcQnjshcLrqPEiiphnt+VTTvDP6mHBL9j1aNUkY4Ue1gvwnGLVlOhGeYrnZaMgRK6+PKCUXaDbC7qtbW8gIkhL7aGCsOr/C56SJMy/BCZfxd1nWzAOxSDPgVsmerOBYfNqltV9/hWCqBywINIR+5dIg6JTJ72pcEpEjcYgXkE2YEFXV1JHnsKgbLWNlhScqb2UmyRkQyytRLtL+38TGxkxCflmO+5Z8CSSNY7GidjMIZ7Q4zMjA2n1nGrlTDkzwDCsw+wqFPGQA179cnfGWOWRVruj16z6XyvxvjJwbz0wQZ75XK5tKSb7FNyeIEs4TT4jk+S4dhPeAUC5y+bDYirYgM4GC7uEnztnZyaVWQ7B381AK4Qdrwt51ZqExKbQpTUNn+EjqoTwvqNj4kqx5QUCI0ThS/YkOxJCXmPUWZbhjpCg56i+2aB6CmK2JGhn57K5mj0MNdBXA4/WnwH6XoPWJzK5Nyu2zB3nAZp+S5hpQs+p1vN1/wsjk=',
];
