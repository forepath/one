import {
  APP_STORE_LIMITS,
  isInstallable,
  lintTemplateVersion,
  parseIndex,
  parseManifest,
  TemplateFormatError,
  type LintIssue,
  type RepositoryIndex,
} from '@forepath/decabill/shared/util-app-store';
import { Injectable, Logger } from '@nestjs/common';

import { DEFAULT_REPOSITORY_NAME, DEFAULT_REPOSITORY_URL } from '../constants/application-store.constants';
import {
  appStorePublicKeys,
  appStoreRefreshMinutes,
  appStoreRepositoryRef,
  appStoreRepositoryUrl,
} from '../constants/application-store.settings';
import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import type { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreRepositoriesRepository } from '../repositories/app-store-repositories.repository';
import { AppStoreTemplateVersionsRepository } from '../repositories/app-store-template-versions.repository';
import { parseTrustedKeys, sha256Hex, verifyIndexSignature } from '../utils/app-store-signature.utils';

import { AppStoreEventsService } from './app-store-events.service';
import { AppStoreGitService, RepositoryFetchError, type FetchedRepository } from './app-store-git.service';

export interface RepositorySyncResult {
  status: AppStoreRepositoryEntity['status'];
  error: string | null;
  apps: number;
  versions: number;
  installable: number;
}

/** SVG icons are served as images only; anything script-like is refused anyway. */
function isSafeSvg(text: string): boolean {
  const head = text.trimStart().slice(0, 200).toLowerCase();

  return (
    (head.startsWith('<svg') || head.startsWith('<?xml')) &&
    !/<script|<foreignobject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object|xlink:href\s*=\s*["']?(?!#)/i.test(text)
  );
}

/**
 * Synchronizes template repositories: fetch → verify the index signature with the repository's keys (before
 * parsing) → parse the index → refuse an index older than the cached one (rollback protection, takedowns stick) →
 * read every version's files and check them against the index digests → parse and lint each manifest → replace the
 * cached versions. A failed sync keeps serving the last verified cache (`status: error`).
 */
@Injectable()
export class AppStoreSyncService {
  private readonly logger = new Logger(AppStoreSyncService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly repositories: AppStoreRepositoriesRepository,
    private readonly versions: AppStoreTemplateVersionsRepository,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly git: AppStoreGitService,
    private readonly events: AppStoreEventsService,
  ) {}

  /** The default repository row of the tenant (URL, ref and keys follow the settings). */
  async ensureDefaultRepository(): Promise<AppStoreRepositoryEntity> {
    const existing = await this.repositories.findDefault();
    const url = appStoreRepositoryUrl();
    const ref = appStoreRepositoryRef();

    if (existing) {
      if (existing.url !== url || existing.ref !== ref) {
        // Another source may be private: only the official templates are listed publicly without a decision.
        if (existing.url !== url) existing.publicListing = url === DEFAULT_REPOSITORY_URL;

        existing.url = url;
        existing.ref = ref;

        return await this.repositories.save(existing);
      }

      return existing;
    }

    const byName = await this.repositories.findByName(DEFAULT_REPOSITORY_NAME);

    return await this.repositories.create({
      name: byName ? `${DEFAULT_REPOSITORY_NAME}-default` : DEFAULT_REPOSITORY_NAME,
      url,
      ref,
      publicKeys: '',
      trusted: true,
      isDefault: true,
      publicListing: url === DEFAULT_REPOSITORY_URL,
      enabled: true,
      status: 'pending',
    });
  }

  /** Effective trust roots: the default repository uses the setting when set, else its own keys. */
  effectiveKeys(repository: AppStoreRepositoryEntity): string {
    return repository.isDefault ? appStorePublicKeys() || repository.publicKeys : repository.publicKeys;
  }

  /** Background job: syncs repositories whose refresh is due (or never synced). */
  async syncDue(now = new Date()): Promise<void> {
    await this.ensureDefaultRepository();

    const refreshMs = appStoreRefreshMinutes() * 60_000;

    for (const repository of await this.repositories.findAll()) {
      if (!repository.enabled) continue;

      const due = !repository.lastAttemptAt || now.getTime() - repository.lastAttemptAt.getTime() >= refreshMs;
      const sourceChanged = repository.sourceHash !== this.sourceHash(repository);

      if (due || sourceChanged) {
        await this.sync(repository.id).catch((error: unknown) =>
          this.logger.warn(`Repository ${repository.name} sync failed: ${(error as Error).message}`),
        );
      }
    }
  }

  async sync(repositoryId: string): Promise<RepositorySyncResult> {
    if (this.running.has(repositoryId)) {
      return { status: 'pending', error: 'A sync of this repository is running', apps: 0, versions: 0, installable: 0 };
    }

    this.running.add(repositoryId);

    try {
      // The default repository follows the settings (URL, ref), also for a sync started by hand.
      await this.ensureDefaultRepository();

      return await this.syncNow(repositoryId);
    } finally {
      this.running.delete(repositoryId);
    }
  }

  private sourceHash(repository: AppStoreRepositoryEntity): string {
    return sha256Hex(`${repository.url}\n${repository.ref}\n${this.effectiveKeys(repository)}`);
  }

  private async syncNow(repositoryId: string): Promise<RepositorySyncResult> {
    const repository = await this.repositories.findById(repositoryId);

    if (!repository) throw new Error('Repository not found');

    const empty = { apps: 0, versions: 0, installable: 0 };

    repository.lastAttemptAt = new Date();

    if (!repository.enabled) {
      repository.status = 'disabled';
      await this.repositories.save(repository);

      return { status: 'disabled', error: null, ...empty };
    }

    const { keys, errors: keyErrors } = parseTrustedKeys(this.effectiveKeys(repository));

    if (repository.keyFingerprint && !keys.some((key) => key.fingerprint === repository.keyFingerprint)) {
      // The key that signed the cached index is no longer trusted (removed or rotated): its templates must not stay
      // installable. Installed applications keep running; they only lose the cached template versions.
      await this.versions.replaceAll(repository.id, []);
      repository.index = null;
      repository.indexDigest = null;
      repository.generatedAt = null;
      repository.resolvedCommit = null;
      repository.keyFingerprint = null;
    }

    if (keys.length === 0) {
      repository.status = 'untrusted';
      repository.error = keyErrors[0] ?? 'No signing key configured: the repository is not fetched';
      await this.repositories.save(repository);

      return { status: 'untrusted', error: repository.error, ...empty };
    }

    const sourceHash = this.sourceHash(repository);
    let fetched: FetchedRepository;

    try {
      fetched = await this.git.fetch(repository.url, repository.ref);
    } catch (error) {
      return await this.fail(repository, error instanceof RepositoryFetchError ? error.message : 'Fetch failed');
    }

    try {
      const indexBytes = fetched.files.get('index.yaml');
      const signature = fetched.files.get('index.yaml.sig');

      if (!indexBytes || !signature) throw new TemplateFormatError('index.yaml and index.yaml.sig are required');

      if (indexBytes.length > APP_STORE_LIMITS.indexBytes || signature.length > APP_STORE_LIMITS.signatureBytes) {
        throw new TemplateFormatError('index.yaml or its signature is too large');
      }

      const fingerprint = verifyIndexSignature(indexBytes, signature.toString('utf8'), keys);

      if (!fingerprint) throw new TemplateFormatError('The index signature does not match a trusted key');

      const index = parseIndex(indexBytes.toString('utf8'));
      const generatedAt = new Date(index.generatedAt);

      if (
        repository.sourceHash === sourceHash &&
        repository.generatedAt &&
        generatedAt.getTime() < repository.generatedAt.getTime()
      ) {
        throw new TemplateFormatError('The index is older than the one already verified (rollback refused)');
      }

      const rows = this.readVersions(index, fetched.files, repository.trusted);

      await this.versions.replaceAll(repository.id, rows);

      repository.status = 'ok';
      repository.error = null;
      repository.sourceHash = sourceHash;
      repository.index = index as unknown as Record<string, unknown>;
      repository.indexDigest = sha256Hex(indexBytes);
      repository.generatedAt = generatedAt;
      repository.resolvedCommit = fetched.commit;
      repository.keyFingerprint = fingerprint;
      repository.transport = fetched.transport;
      repository.lastSuccessAt = new Date();
      await this.repositories.save(repository);
      await this.applyTakedowns(repository, index);

      const result: RepositorySyncResult = {
        status: 'ok',
        error: null,
        apps: index.apps.length,
        versions: rows.length,
        installable: rows.filter((row) => row.installable).length,
      };

      this.events.repositorySynced(repository, result);

      return result;
    } catch (error) {
      const message =
        error instanceof TemplateFormatError
          ? error.message
          : `The repository could not be read: ${(error as Error).message}`;

      return await this.fail(repository, message);
    }
  }

  private async fail(repository: AppStoreRepositoryEntity, message: string): Promise<RepositorySyncResult> {
    // Scheduled refreshes of a repository that stays broken report the failure once, not on every attempt.
    const alreadyReported = repository.status === 'error' && repository.error === message.slice(0, 2000);

    repository.status = 'error';
    repository.error = message.slice(0, 2000);
    await this.repositories.save(repository);

    if (!alreadyReported) {
      this.events.repositorySyncFailed(repository, repository.error);
    }

    return { status: 'error', error: repository.error, apps: 0, versions: 0, installable: 0 };
  }

  private readVersions(
    index: RepositoryIndex,
    files: Map<string, Buffer>,
    trusted: boolean,
  ): Array<Omit<AppStoreTemplateVersionEntity, 'id' | 'tenantId' | 'repositoryId' | 'createdAt' | 'repository'>> {
    const rows: Array<
      Omit<AppStoreTemplateVersionEntity, 'id' | 'tenantId' | 'repositoryId' | 'createdAt' | 'repository'>
    > = [];
    const takenDown = (app: string, version: string) =>
      index.takedowns.some(
        (entry) => entry.app === app && (entry.versions === '*' || entry.versions.includes(version)),
      );

    for (const app of index.apps) {
      let iconSvg: string | null = null;

      if (app.icon) {
        const icon = files.get(`apps/${app.name}/icon.svg`);

        if (icon && icon.length <= APP_STORE_LIMITS.iconBytes && sha256Hex(icon) === app.icon) {
          const text = icon.toString('utf8');

          iconSvg = isSafeSvg(text) ? text : null;
        }
      }

      for (const version of app.versions) {
        if (takenDown(app.name, version.version)) continue;

        const base = `apps/${app.name}/${version.version}`;
        const read = (name: string, maxBytes: number): string | null => {
          const content = files.get(`${base}/${name}`);
          const expected = version.files[name];

          if (!content || !expected) return null;

          if (content.length > maxBytes) throw new TemplateFormatError(`${base}/${name} is too large`);

          if (sha256Hex(content) !== expected)
            throw new TemplateFormatError(`${base}/${name} does not match the index`);

          return content.toString('utf8');
        };
        const issues: LintIssue[] = [];
        let manifest;
        let composeYaml = '';
        let composeSwarmYaml: string | null = null;

        try {
          const manifestText = read('manifest.yaml', APP_STORE_LIMITS.manifestBytes);

          composeYaml = read('compose.yaml', APP_STORE_LIMITS.composeBytes) ?? '';

          if (!manifestText || !composeYaml)
            throw new TemplateFormatError(`${base}: manifest.yaml or compose.yaml missing`);

          manifest = parseManifest(manifestText);

          if (manifest.name !== app.name || manifest.version !== version.version) {
            throw new TemplateFormatError(`${base}: manifest name or version does not match its folder`);
          }

          composeSwarmYaml = read('compose.swarm.yaml', APP_STORE_LIMITS.composeBytes);

          issues.push(
            ...lintTemplateVersion(composeYaml, manifest, {
              trusted,
              license: app.license,
              role: app.role,
              ...(composeSwarmYaml ? { composeSwarmYaml } : {}),
            }),
          );
        } catch (error) {
          // A file that does not match the signed index fails the whole sync; format problems only this version.
          if (error instanceof TemplateFormatError && /does not match the index|too large/.test(error.message)) {
            throw error;
          }

          this.logger.warn(`${base} skipped: ${(error as Error).message}`);
          continue;
        }

        const digest = sha256Hex(
          Object.entries(version.files)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, hash]) => `${name}:${hash}`)
            .join('\n'),
        );

        rows.push({
          app: app.name,
          version: version.version,
          manifest,
          composeYaml,
          composeSwarmYaml,
          readmeEn: read('README.md', APP_STORE_LIMITS.readmeBytes),
          readmeDe: read('README.de.md', APP_STORE_LIMITS.readmeBytes),
          iconSvg,
          lint: issues,
          installable: isInstallable(issues),
          digest,
        });
      }
    }

    return rows;
  }

  /** Flags installations of versions the publisher took down (they keep running). */
  private async applyTakedowns(repository: AppStoreRepositoryEntity, index: RepositoryIndex): Promise<void> {
    for (const installation of await this.installations.findAll(5000)) {
      if (installation.repositoryId !== repository.id) continue;

      const entry = index.takedowns.find(
        (takedown) =>
          takedown.app === installation.app &&
          (takedown.versions === '*' || takedown.versions.includes(installation.version)),
      );
      const reason = entry?.reason.slice(0, 500) ?? null;

      if (reason !== installation.takedownReason) {
        await this.installations.updateStatus(installation.id, { takedownReason: reason });

        if (reason) this.events.installationTakenDown(installation, reason);
      }
    }
  }
}
