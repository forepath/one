import {
  type AddonNavigationArea,
  type AddonNavigationEntryDefinition,
  type AddonNavigationVisibilityContext,
  isValidAddonNavigationEntry,
  type ResolvedAddonNavigationEntry,
  sortResolvedNavigationEntries,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';

import { AddonsRepository } from '../repositories/addons.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { AddonOfferingService } from './addon-offering.service';

/** Upper bound for one module-declared `isVisible` rule; slower rules hide their entry. */
export const ADDON_NAVIGATION_VISIBILITY_TIMEOUT_MS = 2_000;

export interface AddonNavigationResult {
  customer: ResolvedAddonNavigationEntry[];
  admin: ResolvedAddonNavigationEntry[];
}

interface CandidateEntry {
  moduleKey: string;
  moduleName: string;
  entry: AddonNavigationEntryDefinition;
}

/**
 * Resolves the sidebar entries add-on modules contribute (`BillingAddonModule.navigationEntries`) for one user.
 * Admin entries are only ever resolved for admins and managers, whatever a module's own rule returns.
 */
@Injectable()
export class AddonNavigationService {
  private readonly logger = new Logger(AddonNavigationService.name);

  constructor(
    private readonly registry: AddonModuleRegistryService,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly addonsRepository: AddonsRepository,
    private readonly offering: AddonOfferingService,
  ) {}

  async resolveForUser(ctx: AddonNavigationVisibilityContext): Promise<AddonNavigationResult> {
    const candidates = this.collectCandidates();
    const customerCandidates = candidates.filter((c) => c.entry.area === 'customer');
    const adminCandidates = ctx.isAdmin ? candidates.filter((c) => c.entry.area === 'admin') : [];
    const [customer, admin] = await Promise.all([
      this.resolveArea(customerCandidates, ctx, 'customer'),
      this.resolveArea(adminCandidates, ctx, 'admin'),
    ]);

    return { customer, admin };
  }

  /** Valid entries of every registered module, deduplicated by `${area}:${id}` (first registered module wins). */
  private collectCandidates(): CandidateEntry[] {
    const seen = new Set<string>();
    const result: CandidateEntry[] = [];

    for (const module of this.registry.list()) {
      for (const entry of module.navigationEntries ?? []) {
        if (!isValidAddonNavigationEntry(entry)) {
          this.logger.warn(`Skipping invalid navigation entry of add-on module ${module.key}`);
          continue;
        }

        const dedupeKey = `${entry.area}:${entry.id}`;

        if (seen.has(dedupeKey)) {
          continue;
        }

        seen.add(dedupeKey);
        result.push({ moduleKey: module.key, moduleName: module.displayName, entry });
      }
    }

    return result;
  }

  private async resolveArea(
    candidates: CandidateEntry[],
    ctx: AddonNavigationVisibilityContext,
    area: AddonNavigationArea,
  ): Promise<ResolvedAddonNavigationEntry[]> {
    if (candidates.length === 0) {
      return [];
    }

    const defaultVisibleModules = await this.resolveDefaultVisibleModules(
      candidates.filter((c) => !c.entry.isVisible).map((c) => c.moduleKey),
      ctx,
      area,
    );
    const visibility = await Promise.all(
      candidates.map((candidate) =>
        candidate.entry.isVisible
          ? this.runVisibilityRule(candidate, ctx)
          : Promise.resolve(defaultVisibleModules.has(candidate.moduleKey)),
      ),
    );

    return sortResolvedNavigationEntries(
      candidates
        .filter((_, index) => visibility[index])
        .map(({ moduleKey, moduleName, entry }) => ({
          id: entry.id,
          label: entry.label.trim(),
          icon: entry.icon,
          order: Math.trunc(entry.order),
          moduleKey,
          moduleName,
        })),
    );
  }

  private async resolveDefaultVisibleModules(
    moduleKeys: string[],
    ctx: AddonNavigationVisibilityContext,
    area: AddonNavigationArea,
  ): Promise<Set<string>> {
    const unique = [...new Set(moduleKeys)];

    if (unique.length === 0) {
      return new Set();
    }

    try {
      // Customer entries: an active plan offers the add-on, so its pages can be set up before the first service uses it
      // (e.g. backup targets), OR one of the customer's services has it (the plan may be retired).
      if (area === 'customer') {
        return new Set(await this.offering.findAvailableModuleKeys(ctx.userId, unique));
      }

      // Admin entries: the module's catalog add-on is active AND at least one service of the tenant uses it (integrated
      // add-ons are always active in the catalog, so the catalog alone would show the entry everywhere).
      const [active, inUse] = await Promise.all([
        this.findCatalogActiveModules(unique),
        this.subscriptionAddonsRepository.findActiveModuleKeysInTenant(unique),
      ]);
      const used = new Set(inUse);

      return new Set(active.filter((key) => used.has(key)));
    } catch (error) {
      this.logger.warn(`Navigation visibility lookup failed: ${(error as Error).message}`);

      return new Set();
    }
  }

  /** Module keys (of `moduleKeys`) with an active catalog add-on in the current tenant. */
  private async findCatalogActiveModules(moduleKeys: string[]): Promise<string[]> {
    const active = await Promise.all(
      moduleKeys.map(async (moduleKey) => {
        const addons = await this.addonsRepository.findByModuleKey(moduleKey);

        return addons.some((addon) => addon.isActive);
      }),
    );

    return moduleKeys.filter((_, index) => active[index]);
  }

  private async runVisibilityRule(candidate: CandidateEntry, ctx: AddonNavigationVisibilityContext): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;

    try {
      const timeout = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), ADDON_NAVIGATION_VISIBILITY_TIMEOUT_MS);
      });
      const rule = Promise.resolve()
        .then(() => candidate.entry.isVisible?.({ userId: ctx.userId, isAdmin: ctx.isAdmin }))
        .then((visible) => visible === true);

      return await Promise.race([rule, timeout]);
    } catch (error) {
      this.logger.warn(
        `Navigation entry ${candidate.entry.area}:${candidate.entry.id} of ${candidate.moduleKey} failed: ${(error as Error).message}`,
      );

      return false;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
