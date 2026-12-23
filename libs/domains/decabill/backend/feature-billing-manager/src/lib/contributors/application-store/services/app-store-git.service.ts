import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { constants } from 'node:fs';
import { chmod, mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { isPrivateOrLoopbackIp } from '@forepath/shared/shared/util-network-address';
import { Injectable, Logger } from '@nestjs/common';

import {
  appStoreAllowInsecureSources,
  appStoreSshKnownHosts,
  appStoreSshPrivateKey,
} from '../constants/application-store.settings';
import {
  fetchAttempts,
  isValidRef,
  KNOWN_HOSTS_GITHUB,
  parseRepositoryUrl,
  type RepositorySource,
} from '../utils/app-store-source.utils';

const CLONE_TIMEOUT_MS = 120_000;
/** Largest checkout accepted (all files together). */
const MAX_CHECKOUT_BYTES = 64 * 1024 * 1024;
const MAX_FILES = 20_000;

/** Files of a fetched repository (relative POSIX paths); only regular files, symlinks are refused. */
export interface FetchedRepository {
  files: Map<string, Buffer>;
  commit: string;
  transport: 'ssh' | 'https' | 'http';
}

export class RepositoryFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RepositoryFetchError';
  }
}

/**
 * Shallow, read-only clones of template repositories with the system `git`: one branch or tag, no tags, no
 * submodules, no LFS, no hooks, no local transports. SSH uses the configured key with pinned host keys (GitHub's
 * published keys plus `BILLING_APP_STORE_SSH_KNOWN_HOSTS`); https is anonymous. Hostnames must resolve to public
 * addresses (development may allow private ones). The checkout is read into memory and deleted right away.
 */
@Injectable()
export class AppStoreGitService {
  private readonly logger = new Logger(AppStoreGitService.name);

  async fetch(url: string, ref: string): Promise<FetchedRepository> {
    const allowInsecure = appStoreAllowInsecureSources();
    const source = parseRepositoryUrl(url, { allowInsecure });

    if (!source) {
      throw new RepositoryFetchError('The repository URL is not supported (https or SSH, no credentials)');
    }

    if (!isValidRef(ref)) {
      throw new RepositoryFetchError('The branch or tag name is not valid');
    }

    const sshKey = appStoreSshPrivateKey();
    const attempts = fetchAttempts(source, { hasSshKey: !!sshKey });
    const errors: string[] = [];

    for (const attempt of attempts) {
      try {
        return await this.fetchOnce(attempt, ref, sshKey, allowInsecure);
      } catch (error) {
        const message = error instanceof RepositoryFetchError ? error.message : 'unexpected error';

        errors.push(`${attempt.transport}: ${message}`);
        this.logger.warn(`Fetching ${attempt.url} (${ref}) over ${attempt.transport} failed: ${message}`);
      }
    }

    throw new RepositoryFetchError(errors.join('; ') || 'The repository could not be fetched');
  }

  private async fetchOnce(
    source: RepositorySource,
    ref: string,
    sshKey: string,
    allowInsecure: boolean,
  ): Promise<FetchedRepository> {
    const pinnedAddress = await this.assertPublicHost(source.host, allowInsecure);
    const work = await mkdtemp(join(tmpdir(), 'decabill-app-store-'));
    const checkout = join(work, 'repo');
    const env: NodeJS.ProcessEnv = {
      PATH: process.env['PATH'] ?? '/usr/bin:/bin',
      HOME: work,
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_LFS_SKIP_SMUDGE: '1',
      GIT_ASKPASS: '/bin/false',
      SSH_ASKPASS: '/bin/false',
    };

    try {
      if (source.transport === 'ssh') {
        if (!sshKey) throw new RepositoryFetchError('no SSH key configured');

        const keyFile = join(work, 'id');
        const knownHosts = join(work, 'known_hosts');

        await writeFile(keyFile, `${sshKey}\n`, { mode: 0o600 });
        await chmod(keyFile, 0o600);
        await writeFile(knownHosts, `${[...KNOWN_HOSTS_GITHUB, appStoreSshKnownHosts()].filter(Boolean).join('\n')}\n`);
        env['GIT_SSH_COMMAND'] = [
          'ssh',
          `-i ${keyFile}`,
          '-o IdentitiesOnly=yes',
          '-o BatchMode=yes',
          '-o StrictHostKeyChecking=yes',
          `-o UserKnownHostsFile=${knownHosts}`,
          '-o ConnectTimeout=15',
          ...(source.port ? [`-p ${source.port}`] : []),
        ].join(' ');
      }

      const cloneArgs = (shallow: boolean): string[] => [
        '-c',
        'protocol.allow=never',
        '-c',
        `protocol.${source.transport === 'ssh' ? 'ssh' : source.transport}.allow=always`,
        '-c',
        'core.symlinks=false',
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'http.followRedirects=false',
        // https: git connects to the address checked above (no second lookup that could rebind to a private address).
        // SSH relies on the pinned host keys instead.
        ...(pinnedAddress && source.transport === 'https'
          ? [
              '-c',
              `http.curloptResolve=${source.host}:${source.port ?? 443}:${pinnedAddress.includes(':') ? `[${pinnedAddress}]` : pinnedAddress}`,
            ]
          : []),
        '-c',
        'submodule.recurse=false',
        'clone',
        ...(shallow ? ['--depth=1'] : []),
        '--single-branch',
        '--no-tags',
        `--branch=${ref}`,
        '--',
        source.url,
        checkout,
      ];

      try {
        await this.git(cloneArgs(true), work, env);
      } catch (error) {
        // Servers without shallow support (e.g. the dumb http transport): one full clone of the single branch.
        if (!(error instanceof RepositoryFetchError) || !/shallow/i.test(error.message)) throw error;

        await rm(checkout, { recursive: true, force: true }).catch(() => undefined);
        await this.git(cloneArgs(false), work, env);
      }

      const commit = (await this.git(['-C', checkout, 'rev-parse', 'HEAD'], work, env)).trim();

      if (!/^[a-f0-9]{40,64}$/.test(commit)) throw new RepositoryFetchError('the checkout has no commit');

      return { files: await this.readTree(checkout), commit, transport: source.transport };
    } finally {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** Resolves the host once and refuses private targets; returns the address git must connect to (null: insecure). */
  private async assertPublicHost(host: string, allowInsecure: boolean): Promise<string | null> {
    if (allowInsecure) return null;

    let addresses: Array<{ address: string }>;

    try {
      addresses = await lookup(host, { all: true, verbatim: true });
    } catch {
      throw new RepositoryFetchError(`${host} could not be resolved`);
    }

    if (addresses.length === 0 || addresses.some((entry) => isPrivateOrLoopbackIp(entry.address))) {
      throw new RepositoryFetchError(`${host} resolves to a private or loopback address`);
    }

    return addresses[0]!.address;
  }

  private async readTree(root: string): Promise<Map<string, Buffer>> {
    const files = new Map<string, Buffer>();
    let total = 0;
    const walk = async (directory: string): Promise<void> => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.name === '.git') continue;

        const path = join(directory, entry.name);

        // Types from readdir are not followed: symbolic links are never entered or read.
        if (entry.isSymbolicLink()) continue;

        if (entry.isDirectory()) {
          await walk(path);
          continue;
        }

        if (!entry.isFile()) continue;

        // Checked and read through one handle (O_NOFOLLOW: a path swapped for a link in between is refused).
        const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null);

        if (!handle) continue;

        try {
          const stats = await handle.stat();

          if (!stats.isFile()) continue;

          total += stats.size;

          if (files.size >= MAX_FILES || total > MAX_CHECKOUT_BYTES) {
            throw new RepositoryFetchError('the repository is too large');
          }

          files.set(relative(root, path).split(sep).join('/'), await handle.readFile());
        } finally {
          await handle.close();
        }
      }
    };

    await walk(root);

    return files;
  }

  private git(args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        'git',
        args,
        { cwd, env, timeout: CLONE_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) => {
          if (error) {
            const detail = String(stderr || error.message)
              .split('\n')
              .map((line) => line.trim())
              .filter((line) => line && !line.startsWith('Cloning into'))
              .slice(-2)
              .join(' ')
              // Never echo key paths or temporary directories.
              .replace(/\/tmp\/decabill-app-store-[^\s'"]+/g, '<tmp>')
              .slice(0, 300);

            reject(new RepositoryFetchError(detail || 'git failed'));

            return;
          }

          resolve(String(stdout));
        },
      );
    });
  }
}
