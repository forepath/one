import {
  CONTRIBUTOR_JOB_MAX_INTERVAL_MS,
  type ContributorJobContext,
  type ContributorJobDefinition,
  type RegisteredContributorJob,
  sanitizeContributorJobDefinition,
} from '@forepath/decabill/backend/util-contributor-host';
import { type Registration, Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable, Optional } from '@nestjs/common';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ProviderModuleRegistryService } from './provider-module-registry.service';
import { ScriptModuleRegistryService } from './script-module-registry.service';

@Injectable()
export class ContributorJobRegistryService {
  private jobs: RegisteredContributorJob[] = [];

  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    private readonly scriptModuleRegistry: ScriptModuleRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    @Optional() private readonly registrations?: Registrations,
  ) {}

  /**
   * Flatten and validate jobs from provider, addon, integrated-stack, and script code modules.
   * Call after builtin + `DYNAMIC_*` registration.
   */
  rebuild(): void {
    const next: RegisteredContributorJob[] = [];
    const seen = new Set<string>();

    this.appendJobs(next, seen, 'provider', this.providerModuleRegistry.list());
    this.appendJobs(next, seen, 'addon', this.addonModuleRegistry.list());
    this.appendJobs(next, seen, 'integrated', this.integratedStackRegistry.list());
    this.appendJobs(next, seen, 'script', this.scriptModuleRegistry.list());

    for (const registration of this.registrations?.set.contributors ?? []) {
      this.appendJobs(next, seen, registration.family as RegisteredContributorJob['source'], [
        { key: registration.key, jobs: this.jobsOf(registration) },
      ]);
    }

    this.jobs = next;
  }

  list(): RegisteredContributorJob[] {
    return [...this.jobs];
  }

  /** Jobs of a root file. Nest creates their handlers. */
  private jobsOf(registration: Registration): ContributorJobDefinition[] {
    return (registration.jobs ?? []).map(({ key, run, enabled, intervalMs, cron }) => ({
      key,
      isEnabled: enabled,
      intervalMs: intervalMs?.() ?? CONTRIBUTOR_JOB_MAX_INTERVAL_MS,
      ...(cron ? { cron } : {}),
      run: (context: ContributorJobContext) =>
        (this.registrations as Registrations).instanceOf(registration, run).run(context),
    }));
  }

  private appendJobs(
    target: RegisteredContributorJob[],
    seen: Set<string>,
    source: RegisteredContributorJob['source'],
    modules: ReadonlyArray<{ key?: string; id?: string; jobs?: ContributorJobDefinition[] }>,
  ): void {
    for (const module of modules) {
      const sourceKey = (module.key ?? module.id)?.trim() ?? '';

      for (const raw of module.jobs ?? []) {
        const definition = sanitizeContributorJobDefinition(raw);
        const identity = `${source}:${sourceKey}:${definition.key}`;

        if (seen.has(identity)) {
          throw new Error('Duplicate contributor job registration');
        }

        seen.add(identity);
        target.push({ source, sourceKey, definition });
      }
    }
  }
}
