import {
  compareSemVer,
  entryEditability,
  expressionReferences,
  indexSchema,
  isInstallable,
  lintTemplateVersion,
  type LintIssue,
  normalizeText,
  type RepositoryIndex,
  suggestedLimits,
  type TemplateManifest,
  templateTargets,
} from '@forepath/decabill/shared/util-app-store';
import { Injectable, NotFoundException } from '@nestjs/common';

import { appStorePublicKeys } from '../constants/application-store.settings';
import type {
  AppStoreAppDto,
  AppStoreEnvFieldDto,
  AppStoreRepositoryDto,
  AppStoreTemplateDto,
  PublicApplicationDto,
} from '../dto/application-store.dto';
import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import type { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';
import { AppStoreRepositoriesRepository } from '../repositories/app-store-repositories.repository';
import { AppStoreTemplateVersionsRepository } from '../repositories/app-store-template-versions.repository';

type VersionSummary = Pick<
  AppStoreTemplateVersionEntity,
  'id' | 'repositoryId' | 'app' | 'version' | 'installable' | 'lint' | 'manifest'
>;

/** Newest installable version (stable first) of a list. */
export function latestInstallable(
  versions: Array<{ version: string; installable: boolean; channel: string }>,
): string | null {
  const installable = versions.filter((version) => version.installable);
  const pick = (list: typeof installable) => [...list].sort((a, b) => compareSemVer(b.version, a.version))[0]?.version;

  return pick(installable.filter((version) => version.channel === 'stable')) ?? pick(installable) ?? null;
}

/** Why a version cannot be installed, for its author: templates of own repositories are theirs to correct. */
export function notInstallableText({ version, lint }: { version: string; lint: readonly LintIssue[] | null }): string {
  const problems = [
    ...new Set(
      (lint ?? [])
        .filter(({ severity }) => severity === 'error')
        .map(({ service, message }) => `${service ? `service ${service}: ` : ''}${message}`),
    ),
  ];

  return (
    `Version ${version} did not pass the policy check and cannot be installed` +
    (problems.length > 0
      ? `. ${problems.slice(0, 3).join('; ')}${problems.length > 3 ? `; and ${problems.length - 3} more` : ''}. Correct the template in its repository`
      : '')
  ).slice(0, 1000);
}

/**
 * Catalog of the store: apps of every enabled repository with a verified index (also while a later sync fails),
 * their versions with the lint verdict, and the install form of one version.
 */
@Injectable()
export class AppStoreCatalogService {
  constructor(
    private readonly repositories: AppStoreRepositoriesRepository,
    private readonly versions: AppStoreTemplateVersionsRepository,
  ) {}

  async listApps(options: { includeSystem?: boolean } = {}): Promise<AppStoreAppDto[]> {
    const repositories = (await this.repositories.findAll()).filter(
      (repository) => repository.enabled && repository.index,
    );
    const summaries = await this.versions.findSummaries(repositories.map((repository) => repository.id));
    const apps: AppStoreAppDto[] = [];

    for (const repository of repositories) {
      const index = this.indexOf(repository);

      if (!index) continue;

      for (const app of index.apps) {
        const dto = this.toAppDto(repository, app, summaries);

        if (dto.versions.length === 0) continue;

        if (dto.role !== 'app' && !options.includeSystem) continue;

        apps.push(dto);
      }
    }

    return apps.sort((a, b) => Number(b.official) - Number(a.official) || a.title.en.localeCompare(b.title.en));
  }

  /**
   * Apps of the repositories switched to public listing (optionally only the picked ones). System apps, deprecated apps
   * and apps without an installable version are left out; an app of several repositories is listed once.
   */
  async listPublicApps(): Promise<PublicApplicationDto[]> {
    const listed = new Map(
      (await this.repositories.findAll())
        .filter((repository) => repository.publicListing)
        .map((repository) => [repository.id, repository.publicApps ? new Set(repository.publicApps) : null]),
    );

    if (listed.size === 0) return [];

    const apps = new Map<string, AppStoreAppDto>();

    for (const app of await this.listApps()) {
      if (!listed.has(app.repositoryId) || !app.latestVersion || app.deprecated || apps.has(app.name)) continue;

      const picked = listed.get(app.repositoryId);

      if (!picked || picked.has(app.name)) apps.set(app.name, app);
    }

    const repositoryIds = [...listed.keys()];
    const [icons, summaries] = await Promise.all([
      this.versions.findIcons(repositoryIds),
      this.versions.findSummaries(repositoryIds),
    ]);

    return [...apps.values()].map((app) => {
      const icon = icons.get(`${app.repositoryId}/${app.name}`);
      const resources = summaries.find(
        (row) => row.repositoryId === app.repositoryId && row.app === app.name && row.version === app.latestVersion,
      )?.manifest?.['resources'] as { minMemoryMb?: number; minDiskGb?: number } | undefined;

      return {
        name: app.name,
        title: app.title,
        summary: app.summary,
        categories: app.categories,
        license: app.license,
        homepage: app.homepage,
        appVersion: app.versions.find((version) => version.version === app.latestVersion)?.appVersion ?? '',
        targets: app.targets,
        icon: icon ? `data:image/svg+xml;base64,${Buffer.from(icon, 'utf8').toString('base64')}` : null,
        minMemoryMb: resources?.minMemoryMb ?? null,
        minDiskGb: resources?.minDiskGb ?? null,
      };
    });
  }

  async getApp(repositoryId: string, app: string): Promise<AppStoreAppDto> {
    const repository = await this.requireRepository(repositoryId);
    const index = this.indexOf(repository);
    const entry = index?.apps.find((candidate) => candidate.name === app);

    if (!entry) throw new NotFoundException(`Application ${app} not found`);

    const summaries = await this.versions.findSummaries([repository.id]);

    return this.toAppDto(repository, entry, summaries);
  }

  async getTemplate(
    repositoryId: string,
    app: string,
    version: string,
    options: { includeLint?: boolean } = {},
  ): Promise<AppStoreTemplateDto> {
    const appDto = await this.getApp(repositoryId, app);
    const row = await this.versions.find(repositoryId, app, version);

    if (!row) throw new NotFoundException(`Version ${version} of ${app} not found`);

    return this.toTemplateDto(appDto, row, options.includeLint === true);
  }

  /** Verified template version (files included) for installs. */
  async requireVersion(repositoryId: string, app: string, version: string): Promise<AppStoreTemplateVersionEntity> {
    const row = await this.versions.find(repositoryId, app, version);

    if (!row) throw new NotFoundException(`Version ${version} of ${app} not found`);

    // The stored result is from the last synchronisation, maybe of a release with fewer rules.
    const issues = await this.check(row);

    return Object.assign(row, {
      installable: row.installable && (!issues || isInstallable(issues)),
      lint: issues ?? row.lint,
    });
  }

  private async check(row: AppStoreTemplateVersionEntity): Promise<LintIssue[] | null> {
    const repository = await this.repositories.findById(row.repositoryId);
    const app = repository && this.indexOf(repository)?.apps.find(({ name }) => name === row.app);

    // No longer offered: installations that have it can go on.
    if (!app) return null;

    return lintTemplateVersion(row.composeYaml, row.manifest, {
      trusted: repository.trusted,
      license: app.license,
      role: app.role,
      ...(row.composeSwarmYaml ? { composeSwarmYaml: row.composeSwarmYaml } : {}),
    });
  }

  async icon(repositoryId: string, app: string): Promise<string> {
    const svg = await this.versions.findIcon(repositoryId, app);

    if (!svg) throw new NotFoundException('No icon');

    return svg;
  }

  async requireRepository(repositoryId: string): Promise<AppStoreRepositoryEntity> {
    const repository = await this.repositories.findById(repositoryId);

    if (!repository || !repository.enabled || !repository.index) {
      throw new NotFoundException('Repository not found');
    }

    return repository;
  }

  /** Repository row in the API shape (counts from the cached index). */
  async toRepositoryDto(repository: AppStoreRepositoryEntity): Promise<AppStoreRepositoryDto> {
    const summaries = repository.index ? await this.versions.findSummaries([repository.id]) : [];
    const keysFromSettings = repository.isDefault && !!appStorePublicKeys();

    return {
      id: repository.id,
      name: repository.name,
      url: repository.url,
      ref: repository.ref,
      publicKeys: keysFromSettings ? appStorePublicKeys() : repository.publicKeys,
      keysFromSettings,
      trusted: repository.trusted,
      isDefault: repository.isDefault,
      enabled: repository.enabled,
      publicListing: repository.publicListing === true,
      publicApps: repository.publicApps ?? null,
      appNames: (this.indexOf(repository)?.apps ?? [])
        .filter((app) => app.role === 'app')
        .map((app) => app.name)
        .sort(),
      status: repository.status,
      error: repository.error,
      resolvedCommit: repository.resolvedCommit,
      keyFingerprint: repository.keyFingerprint,
      transport: repository.transport,
      generatedAt: repository.generatedAt?.toISOString() ?? null,
      lastAttemptAt: repository.lastAttemptAt?.toISOString() ?? null,
      lastSuccessAt: repository.lastSuccessAt?.toISOString() ?? null,
      apps: new Set(summaries.map((summary) => summary.app)).size,
      versions: summaries.length,
      installable: summaries.filter((summary) => summary.installable).length,
    };
  }

  indexOf(repository: AppStoreRepositoryEntity): RepositoryIndex | null {
    const parsed = indexSchema.safeParse(repository.index);

    return parsed.success ? parsed.data : null;
  }

  private toAppDto(
    repository: AppStoreRepositoryEntity,
    app: RepositoryIndex['apps'][number],
    summaries: VersionSummary[],
  ): AppStoreAppDto {
    const rows = summaries.filter((summary) => summary.repositoryId === repository.id && summary.app === app.name);
    const versions = app.versions
      .flatMap((version) => {
        const row = rows.find((candidate) => candidate.version === version.version);

        return row
          ? [
              {
                version: version.version,
                appVersion: version.appVersion,
                channel: version.channel,
                installable: row.installable,
                targets: templateTargets(row.manifest),
                deprecated: version.deprecated ?? null,
              },
            ]
          : [];
      })
      .sort((a, b) => compareSemVer(b.version, a.version));
    const latestVersion = latestInstallable(versions);

    return {
      repositoryId: repository.id,
      repositoryName: repository.name,
      official: repository.isDefault && repository.trusted,
      name: app.name,
      title: normalizeText(app.title) ?? { en: app.name },
      summary: normalizeText(app.summary) ?? { en: '' },
      categories: app.categories,
      license: app.license,
      homepage: app.homepage ?? null,
      source: app.source ?? null,
      publisher: app.publisher ?? null,
      role: app.role,
      deprecated: app.deprecated ?? null,
      hasIcon: !!app.icon,
      latestVersion,
      targets: versions.find(({ version }) => version === latestVersion)?.targets ?? ['server'],
      versions,
    };
  }

  private toTemplateDto(
    app: AppStoreAppDto,
    row: AppStoreTemplateVersionEntity,
    includeLint: boolean,
  ): AppStoreTemplateDto {
    const manifest: TemplateManifest = row.manifest;
    const readme = row.readmeEn ? { en: row.readmeEn, ...(row.readmeDe ? { de: row.readmeDe } : {}) } : null;

    return {
      app,
      version: manifest.version,
      appVersion: manifest.appVersion,
      channel: manifest.channel,
      installable: row.installable,
      targets: templateTargets(manifest),
      readme,
      releaseNotes: normalizeText(manifest.releaseNotes) ?? null,
      requires: { modules: [...manifest.requires.modules], host: [...manifest.requires.host] },
      resources: manifest.resources ?? null,
      limits: row.installable ? suggestedLimits(row.composeYaml) : [],
      compatibleOsImages: manifest.compatibleOsImages ?? null,
      env: manifest.env.map((entry): AppStoreEnvFieldDto => {
        const staticDefault =
          entry.default !== undefined &&
          expressionReferences(entry.default).length === 0 &&
          !entry.default.includes('$${')
            ? entry.default
            : null;

        return {
          key: entry.key,
          label: normalizeText(entry.label) ?? null,
          description: normalizeText(entry.description) ?? null,
          type: entry.type,
          options: (entry.options ?? []).map((option) => ({
            value: option.value,
            label: normalizeText(option.label) ?? null,
          })),
          required: entry.required,
          secret: entry.secret,
          editable: entryEditability(entry),
          generated: !!entry.generate,
          defaultValue: entry.secret ? null : staticDefault,
          derived: entry.value !== undefined || (entry.default !== undefined && staticDefault === null),
          pattern: entry.pattern ?? null,
          minLength: entry.minLength ?? null,
          maxLength: entry.maxLength ?? null,
          when: entry.when ?? null,
        };
      }),
      ports: manifest.ports.map((port) => ({
        name: port.name,
        service: port.service,
        target: port.target,
        protocol: port.protocol,
        label: normalizeText(port.label) ?? null,
        description: normalizeText(port.description) ?? null,
        modes: [...port.modes],
        default: port.default,
        hostPort: port.hostPort ?? null,
        count: port.count ?? 1,
      })),
      http: manifest.http.map((entry) => ({
        name: entry.name,
        service: entry.service,
        port: entry.port,
        label: normalizeText(entry.label) ?? null,
        hostname: entry.hostname,
      })),
      dependencies: manifest.dependencies.map((dependency) => ({
        name: dependency.name,
        app: dependency.app,
        version: dependency.version ?? null,
        label: normalizeText(dependency.label) ?? null,
        bundled: !!dependency.bundled,
        bundledServices: dependency.bundled?.services ?? [],
        default: dependency.default,
      })),
      outputs: manifest.outputs.map((output) => ({
        key: output.key,
        label: normalizeText(output.label) ?? null,
        secret: output.secret,
      })),
      attachNetworks: manifest.networks.attachExternal,
      updatesFrom: manifest.updates.from ?? null,
      ...(includeLint ? { lint: row.lint } : {}),
    };
  }
}
