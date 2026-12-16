import { signal, type DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  sortOsImageIdsNewestFirst,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  MAX_CHILD_ADDON_DEPTH,
  NO_PROVISIONING_OPTION_KEY,
  isOsImageCompatibleWithAll,
  mergeOsImageCatalogs,
  normalizeAllowedOsImages,
  normalizeOsImagePatterns,
  type OsImage,
  type ServiceTypesService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcMultiSelectOption } from '@forepath/shared/frontend/ui-components';
import { catchError, forkJoin, map, of } from 'rxjs';

import {
  childAddonLinksOf,
  provisioningOptionChildLinks,
  type PlanChildAddonSources,
} from './plan-addon-children.util';

/** Compatibility lists one provisioning option of a plan imposes (option patterns + its mandatory addons). */
export interface PlanOptionOsImageCompatibility {
  optionKey: string;
  lists: ReadonlyArray<readonly string[]>;
}

/** Image option of the plan dialogs (allow-list multi-select or default select). */
export interface PlanOsImageOption {
  id: string;
  label: string;
  disabled: boolean;
  hint?: string;
}

/** Compatibility patterns of a provisioning option key (`none`, `integrated:<key>`, `custom:<scriptId>`). */
export function provisioningOptionOsImagePatterns(
  optionKey: string,
  sources: Pick<PlanChildAddonSources, 'scripts' | 'integratedStacks'>,
): string[] {
  if (optionKey === NO_PROVISIONING_OPTION_KEY) {
    return [...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES];
  }

  if (optionKey.startsWith('integrated:')) {
    const stackKey = optionKey.slice('integrated:'.length).trim();
    const stack = sources.integratedStacks.find((entry) => entry.moduleKey === stackKey);

    return stack?.compatibleOsImages
      ? normalizeOsImagePatterns(stack.compatibleOsImages)
      : [...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES];
  }

  if (optionKey.startsWith('custom:')) {
    const scriptId = optionKey.slice('custom:'.length).trim();

    return normalizeOsImagePatterns(sources.scripts.find((script) => script.id === scriptId)?.compatibleOsImages);
  }

  return [];
}

/** Addon ids reachable from the roots along mandatory child links (roots included), depth-limited. */
export function mandatoryAddonClosure(
  rootIds: Iterable<string>,
  sources: Pick<PlanChildAddonSources, 'addons'>,
): string[] {
  const byId = new Map(sources.addons.map((addon) => [addon.id, addon]));
  const result: string[] = [];
  const queue: Array<{ addonId: string; depth: number }> = [...rootIds].map((addonId) => ({ addonId, depth: 0 }));

  for (let index = 0; index < queue.length; index++) {
    const { addonId, depth } = queue[index];

    if (result.includes(addonId) || !byId.has(addonId)) {
      continue;
    }

    result.push(addonId);

    if (depth + 1 < MAX_CHILD_ADDON_DEPTH) {
      for (const link of childAddonLinksOf(byId.get(addonId))) {
        if (link.mandatory) {
          queue.push({ addonId: link.addonId, depth: depth + 1 });
        }
      }
    }
  }

  return result;
}

/**
 * Per provisioning option: its own patterns plus those of the plan-mandatory addons and the option's mandatory children
 * (the backend checks every option with its mandatory addons). No options: only the mandatory addons apply.
 */
export function planOptionOsImageCompatibility(params: {
  optionKeys: Iterable<string>;
  mandatoryAddonIds: Iterable<string>;
  sources: PlanChildAddonSources;
}): PlanOptionOsImageCompatibility[] {
  const byId = new Map(params.sources.addons.map((addon) => [addon.id, addon]));
  const planMandatory = [...params.mandatoryAddonIds];
  const addonLists = (addonIds: string[]): string[][] =>
    addonIds.map((addonId) => normalizeOsImagePatterns(byId.get(addonId)?.compatibleOsImages));
  const optionKeys = [...params.optionKeys];

  if (optionKeys.length === 0) {
    return [{ optionKey: '', lists: addonLists(mandatoryAddonClosure(planMandatory, params.sources)) }];
  }

  return optionKeys.map((optionKey) => {
    const childRoots = provisioningOptionChildLinks(optionKey, params.sources)
      .filter((link) => link.mandatory)
      .map((link) => link.addonId);

    return {
      optionKey,
      lists: [
        provisioningOptionOsImagePatterns(optionKey, params.sources),
        ...addonLists(mandatoryAddonClosure([...planMandatory, ...childRoots], params.sources)),
      ],
    };
  });
}

/** Image is usable with at least one provisioning option of the plan. */
export function isOsImageUsableByAnyOption(
  imageId: string,
  options: readonly PlanOptionOsImageCompatibility[],
): boolean {
  return options.some((option) => isOsImageCompatibleWithAll(imageId, option.lists));
}

const incompatibleWithOptionsHint = (): string =>
  $localize`:@@featureServicePlans-osImageIncompatibleHint:Not compatible with the plan's provisioning options`;
const notAllowedHint = (): string =>
  $localize`:@@featureServicePlans-osImageNotAllowedHint:Not in the allowed operating systems`;

/** Allow-list options: catalog images; those no provisioning option can run on are disabled. */
export function planAllowedOsImageOptions(
  catalog: readonly OsImage[],
  options: readonly PlanOptionOsImageCompatibility[],
): FpcMultiSelectOption[] {
  return catalog.map((entry) => {
    const usable = isOsImageUsableByAnyOption(entry.id, options);

    return {
      value: entry.id,
      label: entry.label || entry.id,
      ...(usable ? { hint: entry.id } : { hint: incompatibleWithOptionsHint(), disabled: true }),
    };
  });
}

/**
 * Default image options for one provider catalog: usable with at least one provisioning option (options it does not
 * fit preselect their newest compatible image) and, when customer selection is on with a non-empty allow-list, part
 * of that list.
 */
export function planDefaultOsImageOptions(
  catalog: readonly OsImage[],
  options: readonly PlanOptionOsImageCompatibility[],
  restriction: { selectionEnabled: boolean; allowedOsImages: readonly string[] },
): PlanOsImageOption[] {
  const allowed = restriction.selectionEnabled ? normalizeAllowedOsImages(restriction.allowedOsImages) : [];
  // Newest first (default distribution first), like the allow-list, whatever order the provider API returns.
  const order = sortOsImageIdsNewestFirst(catalog.map((entry) => entry.id));
  const sorted = [...catalog].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  return sorted.map((entry) => {
    const label = entry.label || entry.id;

    if (options.length > 0 && !isOsImageUsableByAnyOption(entry.id, options)) {
      return { id: entry.id, label, disabled: true, hint: incompatibleWithOptionsHint() };
    }

    if (allowed.length > 0 && !allowed.includes(entry.id)) {
      return { id: entry.id, label, disabled: true, hint: notAllowedHint() };
    }

    return { id: entry.id, label, disabled: false };
  });
}

/** OS image catalogs of the plan's providers (GET /service-types/providers/:id/os-images), shared by both dialogs. */
export class PlanOsImageCatalogs {
  /** Provider id → catalog (non-deprecated images). Providers without support are absent. */
  readonly catalogs = signal<Record<string, OsImage[]>>({});
  readonly loading = signal(false);
  private loadKey = '';
  private loadCounter = 0;

  constructor(
    private readonly service: Pick<ServiceTypesService, 'getProviderOsImages'>,
    private readonly destroyRef: DestroyRef,
  ) {}

  /** Loads the catalogs of the given providers; unchanged requests are skipped. */
  load(providerIds: readonly string[], serviceTypeId: string | null | undefined): void {
    const key = `${serviceTypeId ?? ''}|${[...providerIds].sort().join(',')}`;

    if (key === this.loadKey) {
      return;
    }

    this.loadKey = key;

    const loadId = ++this.loadCounter;

    if (providerIds.length === 0) {
      this.catalogs.set({});
      this.loading.set(false);

      return;
    }

    this.loading.set(true);
    forkJoin(
      providerIds.map((providerId) =>
        this.service.getProviderOsImages(providerId, serviceTypeId ?? undefined).pipe(
          map((images) => ({ providerId, images: images.filter((image) => !image.deprecated) })),
          catchError(() => of({ providerId, images: [] as OsImage[] })),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((groups) => {
        if (loadId !== this.loadCounter) return;

        this.catalogs.set(Object.fromEntries(groups.map((group) => [group.providerId, group.images])));
        this.loading.set(false);
      });
  }

  reset(): void {
    this.loadKey = '';
    this.loadCounter++;
    this.catalogs.set({});
    this.loading.set(false);
  }

  catalogFor(providerId: string): OsImage[] {
    return this.catalogs()[providerId] ?? [];
  }

  /** Union of the loaded catalogs (by canonical id), newest first. */
  merged(): OsImage[] {
    return mergeOsImageCatalogs(Object.values(this.catalogs()));
  }
}
