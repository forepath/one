import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import type { OsImageDto } from '../dto/os-image.dto';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { ScriptsRepository } from '../repositories/scripts.repository';
import {
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  DEFAULT_OS_IMAGE_ID,
  filterOsImageCatalog,
  formatOsImageLabel,
  isOsImageCompatible,
  normalizeAllowedOsImages,
  normalizeOsImageByProvider,
  normalizeOsImagePatterns,
  OS_IMAGE_BY_PROVIDER_KEY,
  OS_IMAGE_CONFIG_KEY,
  pickPreferredOsImage,
  resolveDefaultOsImageForProvider,
  resolveSelectableOsImages,
} from '../utils/os-image.utils';
import {
  NO_PROVISIONING_OPTION_KEY,
  type PlanProvisioningOption,
} from '../utils/scripts/plan-provisioning-options.utils';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';

/** Provisioning choice of an order or plan option (`service` = integrated key, `custom` or `none`). */
export interface OsImageProvisioningSelection {
  service: string;
  scriptId?: string | null;
}

/** Something with an OS image compatibility list (addon, script). */
export interface OsImageCompatibilitySource {
  name?: string | null;
  compatibleOsImages?: string[] | null;
}

export interface ResolvedOrderOsImage {
  osImage: string;
  osImageProviderRef: string;
}

export interface ResolveOrderOsImageParams {
  plan: Pick<ServicePlanEntity, 'allowCustomerOsImageSelection' | 'allowedOsImages' | 'providerConfigDefaults'>;
  provider: string;
  providerDefaults?: Record<string, string>;
  selection: OsImageProvisioningSelection;
  /** Every addon of the order (requested, plan-mandatory and implied children). */
  addons: ReadonlyArray<Pick<AddonEntity, 'name' | 'compatibleOsImages'>>;
  /** Customer's requested image; ignored unless the plan allows OS selection. */
  requestedOsImage: string | null;
  region?: string | null;
  serverType?: string | null;
}

/**
 * Resolves which OS images an order may use: provider catalog ∩ plan allow-list ∩ provisioning option compatibility
 * ∩ every addon's compatibility, then validates or preselects the image (plan default, else newest compatible).
 */
@Injectable()
export class OsImageSelectionService {
  private readonly logger = new Logger(OsImageSelectionService.name);

  constructor(
    private readonly catalogDispatch: ProviderCatalogDispatchService,
    private readonly scriptsRepository: ScriptsRepository,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
  ) {}

  supportsOsImageSelection(provider: string | null | undefined): boolean {
    return this.catalogDispatch.supportsOsImageSelection(provider);
  }

  /**
   * Provider catalog (deprecated images excluded); empty for providers without OS image support. `serverType`
   * narrows it to images that exist for that server type's architecture.
   */
  async getCatalog(
    provider: string,
    providerDefaults?: Record<string, string>,
    options: { serverType?: string | null; region?: string | null } = {},
  ): Promise<OsImageDto[]> {
    if (!this.supportsOsImageSelection(provider)) {
      return [];
    }

    const architecture = await this.resolveServerTypeArchitecture(
      provider,
      options.serverType,
      providerDefaults,
      options.region,
    );

    return filterOsImageCatalog(await this.catalogDispatch.getOsImages(provider, providerDefaults), { architecture });
  }

  /** Compatibility list of an integrated stack (code-declared). Unknown stacks are not restricted. */
  compatibilityForIntegratedService(service: string): string[] {
    return normalizeOsImagePatterns(this.integratedStackRegistry?.resolve(service)?.compatibleOsImages);
  }

  /** Compatibility list of a provisioning choice: bare server (built-in), integrated stack or custom script. */
  async compatibilityForSelection(selection: OsImageProvisioningSelection): Promise<string[]> {
    if (selection.service === NO_PROVISIONING_OPTION_KEY) {
      return [...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES];
    }

    if (selection.service === 'custom') {
      const scriptId = selection.scriptId?.trim();

      if (!scriptId) {
        return [];
      }

      const script = await this.scriptsRepository.findById(scriptId);

      return normalizeOsImagePatterns(script?.compatibleOsImages);
    }

    return this.compatibilityForIntegratedService(selection.service);
  }

  /**
   * Compatibility list of a plan provisioning option. `scriptOverrides` replaces stored script lists (validating an
   * edit before it is saved).
   */
  async compatibilityForOption(
    option: PlanProvisioningOption,
    scriptOverrides?: ReadonlyMap<string, readonly string[]>,
  ): Promise<string[]> {
    if (option.type === 'none') {
      return [...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES];
    }

    if (option.type === 'integrated') {
      return this.compatibilityForIntegratedService(option.service);
    }

    const override = scriptOverrides?.get(option.scriptId);

    if (override) {
      return normalizeOsImagePatterns(override);
    }

    return this.compatibilityForSelection({ service: 'custom', scriptId: option.scriptId });
  }

  /**
   * Resolves the order's image server-side. Returns null for providers without OS image support (they provision
   * their own default image). Throws 400 when no image fits, or when the requested image is not selectable.
   */
  async resolveOrderOsImage(params: ResolveOrderOsImageParams): Promise<ResolvedOrderOsImage | null> {
    if (!this.supportsOsImageSelection(params.provider)) {
      return null;
    }

    const architecture = await this.resolveServerTypeArchitecture(
      params.provider,
      params.serverType,
      params.providerDefaults,
      params.region,
    );
    const catalog = filterOsImageCatalog(
      await this.catalogDispatch.getOsImages(params.provider, params.providerDefaults),
      {
        architecture,
        region: params.region,
      },
    );
    const catalogIds = catalog.map((entry) => entry.id);
    const selectionEnabled = params.plan.allowCustomerOsImageSelection === true;
    const provisioningPatterns = await this.compatibilityForSelection(params.selection);
    const addonPatterns = params.addons.map((addon) => normalizeOsImagePatterns(addon.compatibleOsImages));
    const selectable = resolveSelectableOsImages({
      catalogIds,
      allowedOsImages: params.plan.allowedOsImages ?? [],
      restrictToAllowed: selectionEnabled,
      compatibilityLists: [provisioningPatterns, ...addonPatterns],
    });
    const withoutAddons = resolveSelectableOsImages({
      catalogIds,
      allowedOsImages: params.plan.allowedOsImages ?? [],
      restrictToAllowed: selectionEnabled,
      compatibilityLists: [provisioningPatterns],
    });

    if (selectable.length === 0) {
      if (withoutAddons.length === 0) {
        throw new BadRequestException(
          'No operating system image is available for the selected provisioning option on this plan',
        );
      }

      const blocking = params.addons
        .filter((addon) => !withoutAddons.some((id) => isOsImageCompatible(id, addon.compatibleOsImages)))
        .map((addon) => addon.name)
        .filter((name): name is string => Boolean(name));

      throw new BadRequestException(
        blocking.length > 0
          ? `No operating system image is compatible with the selected add-ons: ${blocking.join(', ')}`
          : 'No operating system image is compatible with the selected provisioning option and add-ons together',
      );
    }

    let osImage: string | null = null;
    const requested = params.requestedOsImage;

    if (selectionEnabled && requested) {
      if (!selectable.includes(requested)) {
        const conflicting = withoutAddons.includes(requested)
          ? params.addons
              .filter((addon) => !isOsImageCompatible(requested, addon.compatibleOsImages))
              .map((addon) => addon.name)
              .filter((name): name is string => Boolean(name))
          : [];

        throw new BadRequestException(
          conflicting.length > 0
            ? `The selected add-ons are not compatible with ${formatOsImageLabel(requested)}: ${conflicting.join(', ')}`
            : `osImage "${requested}" is not available for this plan`,
        );
      }

      osImage = requested;
    }

    osImage ??= pickPreferredOsImage(
      selectable,
      resolveDefaultOsImageForProvider(params.plan.providerConfigDefaults, params.provider) ?? DEFAULT_OS_IMAGE_ID,
    );

    const entry = catalog.find((candidate) => candidate.id === osImage);

    if (!osImage || !entry) {
      throw new BadRequestException('No operating system image is available for this order');
    }

    return { osImage, osImageProviderRef: entry.providerImage };
  }

  /**
   * Plan save: every provisioning option (with the plan's mandatory addons and the option's mandatory children)
   * must leave at least one image for every provider that supports OS selection, and the defaults must be
   * selectable. Catalog read failures skip the catalog-based checks (logged) instead of blocking plan edits.
   */
  async assertPlanOsImageConfiguration(params: {
    plan: Pick<ServicePlanEntity, 'allowCustomerOsImageSelection' | 'allowedOsImages' | 'providerConfigDefaults'>;
    providers: readonly string[];
    providerDefaults?: Record<string, string>;
    options: ReadonlyArray<{
      option: PlanProvisioningOption;
      label: string;
      mandatoryAddons: ReadonlyArray<Pick<AddonEntity, 'name' | 'compatibleOsImages'>>;
    }>;
    scriptOverrides?: ReadonlyMap<string, readonly string[]>;
  }): Promise<void> {
    const defaults = params.plan.providerConfigDefaults ?? {};
    const selectionEnabled = params.plan.allowCustomerOsImageSelection === true;
    const allowed = normalizeAllowedOsImages(params.plan.allowedOsImages);
    const imageProviders = params.providers.filter((provider) => this.supportsOsImageSelection(provider));

    if (imageProviders.length === 0) {
      if (selectionEnabled) {
        throw new BadRequestException('allowCustomerOsImageSelection requires a provider with an OS image catalog');
      }

      return;
    }

    const byProvider = normalizeOsImageByProvider(defaults[OS_IMAGE_BY_PROVIDER_KEY]);

    for (const providerId of Object.keys(byProvider)) {
      if (!imageProviders.includes(providerId)) {
        throw new BadRequestException(`osImageByProvider references provider "${providerId}" without OS image support`);
      }
    }

    for (const provider of imageProviders) {
      let catalogIds: string[];

      try {
        catalogIds = (await this.getCatalog(provider, params.providerDefaults)).map((entry) => entry.id);
      } catch (error) {
        this.logger.warn(
          `Skipping OS image checks for provider ${provider}: catalog unavailable (${(error as Error).message})`,
        );
        continue;
      }

      const planDefault = resolveDefaultOsImageForProvider(defaults, provider);

      if (planDefault && !catalogIds.includes(planDefault)) {
        throw new BadRequestException(`Default OS image "${planDefault}" is not offered by provider ${provider}`);
      }

      if (planDefault && selectionEnabled && allowed.length > 0 && !allowed.includes(planDefault)) {
        throw new BadRequestException(`Default OS image "${planDefault}" must be one of the allowed OS images`);
      }

      let defaultFitsAnOption = false;

      for (const entry of params.options) {
        const optionPatterns = await this.compatibilityForOption(entry.option, params.scriptOverrides);
        const selectable = resolveSelectableOsImages({
          catalogIds,
          allowedOsImages: allowed,
          restrictToAllowed: selectionEnabled,
          compatibilityLists: [
            optionPatterns,
            ...entry.mandatoryAddons.map((addon) => normalizeOsImagePatterns(addon.compatibleOsImages)),
          ],
        });

        if (selectable.length === 0) {
          const addonNames = entry.mandatoryAddons.map((addon) => addon.name).filter(Boolean);

          throw new BadRequestException(
            `No OS image on ${provider} is compatible with provisioning option "${entry.label}"` +
              (addonNames.length > 0 ? ` and its mandatory add-ons (${addonNames.join(', ')})` : '') +
              (selectionEnabled && allowed.length > 0 ? ' within the allowed OS images' : ''),
          );
        }

        if (planDefault && selectable.includes(planDefault)) {
          defaultFitsAnOption = true;
        }
      }

      // The default is a preference: options it does not fit preselect their newest compatible image instead.
      if (planDefault && params.options.length > 0 && !defaultFitsAnOption) {
        throw new BadRequestException(
          `Default OS image "${planDefault}" is not compatible with any provisioning option of this plan`,
        );
      }
    }
  }

  /** Architecture of a server type (`x86`/`arm`) from the provider catalog; null when unknown. */
  private async resolveServerTypeArchitecture(
    provider: string,
    serverType: string | null | undefined,
    providerDefaults?: Record<string, string>,
    region?: string | null,
  ): Promise<string | null> {
    const id = serverType?.trim();

    if (!id) {
      return null;
    }

    try {
      const regional = region?.trim() && this.catalogDispatch.hasRegionalCatalog?.(provider);
      const types = regional
        ? await this.catalogDispatch.getServerTypes(provider, providerDefaults, { region: region.trim() })
        : await this.catalogDispatch.getServerTypes(provider, providerDefaults);

      return (
        types
          .find((type) => type.id === id)
          ?.architecture?.trim()
          .toLowerCase() ?? null
      );
    } catch {
      return null;
    }
  }
}

/** Keys of providerConfigDefaults owned by OS image selection (kept when syncing schema defaults). */
export const OS_IMAGE_PROVIDER_CONFIG_KEYS = [OS_IMAGE_CONFIG_KEY, OS_IMAGE_BY_PROVIDER_KEY] as const;
