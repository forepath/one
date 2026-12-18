import {
  filterOsImageCatalog,
  isOsImageCompatible,
  normalizeAllowedOsImages,
  pickPreferredOsImage,
  resolveDefaultOsImageForProvider,
  resolveSelectableOsImages,
  sortOsImageIdsNewestFirst,
  type OrderProvisioningOption,
  type OsImage,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Plan fields the OS image resolution reads. */
export type OrderOsImagePlan = Pick<
  ServicePlanResponse,
  'allowCustomerOsImageSelection' | 'allowedOsImages' | 'providerConfigDefaults'
>;

/** Selected addon as far as OS image compatibility is concerned. */
export interface OrderOsImageAddon {
  id: string;
  name: string;
  compatibleOsImages?: string[];
}

export interface OrderOsImageContext {
  /** Catalog of the effective provider (empty while loading or for providers without OS images). */
  catalog: readonly OsImage[];
  /** Architecture of the chosen server type (`x86` / `arm`); unknown = no filter. */
  architecture?: string | null;
  /** Chosen region / location; unknown = no filter. */
  region?: string | null;
  plan: OrderOsImagePlan | null | undefined;
  /** Effective provider (plan default per provider). */
  providerId?: string | null;
  /** Selected provisioning option (null = no restriction). */
  option?: Pick<OrderProvisioningOption, 'label' | 'compatibleOsImages'> | null;
  /** Every selected addon, including mandatory and implied children. */
  addons: readonly OrderOsImageAddon[];
}

/** One entry of the image picker; incompatible images stay visible but disabled with the reason. */
export interface OrderOsImageChoice {
  id: string;
  label: string;
  disabled: boolean;
  reason?: string;
}

export interface OrderOsImageResolution {
  choices: OrderOsImageChoice[];
  /** Selectable canonical ids, newest first. */
  selectable: string[];
  /** Preselection: plan default for the provider when selectable, else the newest of its distribution / Ubuntu. */
  preferred: string | null;
}

/** Customer selection enabled on the plan. */
export function isOrderOsImageSelectionEnabled(plan: OrderOsImagePlan | null | undefined): boolean {
  return plan?.allowCustomerOsImageSelection === true;
}

/** Images the plan offers for the server type and region (allow-list applied only when selection is enabled). */
function offeredImages(context: OrderOsImageContext): OsImage[] {
  const images = filterOsImageCatalog(context.catalog, {
    architecture: context.architecture,
    region: context.region,
  });
  const allowed = isOrderOsImageSelectionEnabled(context.plan)
    ? normalizeAllowedOsImages(context.plan?.allowedOsImages)
    : [];

  return allowed.length > 0 ? images.filter((image) => allowed.includes(image.id)) : images;
}

function compatibilityLists(context: OrderOsImageContext): Array<readonly string[] | undefined> {
  return [context.option?.compatibleOsImages, ...context.addons.map((addon) => addon.compatibleOsImages)];
}

/** Picker entries, selectable ids and the preselection for the current order state. */
export function resolveOrderOsImages(context: OrderOsImageContext): OrderOsImageResolution {
  const offered = offeredImages(context);
  const byId = new Map(offered.map((image) => [image.id, image]));
  const selectable = resolveSelectableOsImages({
    catalogIds: offered.map((image) => image.id),
    allowedOsImages: [],
    restrictToAllowed: false,
    compatibilityLists: compatibilityLists(context),
  });
  const choices = sortOsImageIdsNewestFirst([...byId.keys()]).map((id): OrderOsImageChoice => {
    const image = byId.get(id) as OsImage;
    const label = image.label || id;

    if (context.option && !isOsImageCompatible(id, context.option.compatibleOsImages)) {
      return {
        id,
        label,
        disabled: true,
        reason: $localize`:@@featureOrderOsImage-incompatibleOption:Not supported by ${context.option.label}:option:`,
      };
    }

    const blocking = context.addons.filter((addon) => !isOsImageCompatible(id, addon.compatibleOsImages));

    if (blocking.length > 0) {
      const names = blocking.map((addon) => addon.name).join(', ');

      return {
        id,
        label,
        disabled: true,
        reason: $localize`:@@featureOrderOsImage-incompatibleAddons:Not compatible with ${names}:addons:`,
      };
    }

    return { id, label, disabled: false };
  });
  const preferred = pickPreferredOsImage(
    selectable,
    resolveDefaultOsImageForProvider(context.plan?.providerConfigDefaults, context.providerId),
  );

  return { choices, selectable, preferred };
}

/** The customer's choice when still selectable, else the preselection. */
export function effectiveOrderOsImage(resolution: OrderOsImageResolution, chosen: string | null | undefined): string {
  const value = chosen?.trim().toLowerCase() ?? '';

  return value && resolution.selectable.includes(value) ? value : (resolution.preferred ?? '');
}

/** At least one image remains for the option together with the given addons (only meaningful with a catalog). */
export function hasOrderOsImageFor(
  context: Omit<OrderOsImageContext, 'option'>,
  option: Pick<OrderProvisioningOption, 'label' | 'compatibleOsImages'> | null,
): boolean {
  if (context.catalog.length === 0) {
    return true;
  }

  return resolveOrderOsImages({ ...context, option }).selectable.length > 0;
}

/**
 * Whether an addon fits at least one image of at least one provisioning option of the plan (step 1 eligibility).
 * Without a catalog nothing is known and every addon counts as fitting.
 */
export function addonFitsAnyOrderOsImage(
  context: Omit<OrderOsImageContext, 'option' | 'addons'>,
  options: ReadonlyArray<Pick<OrderProvisioningOption, 'label' | 'compatibleOsImages'>>,
  addon: OrderOsImageAddon,
): boolean {
  if (context.catalog.length === 0) {
    return true;
  }

  const candidates = options.length > 0 ? options : [null];

  return candidates.some((option) => hasOrderOsImageFor({ ...context, addons: [addon] }, option));
}

/** Adds `osImage` to the requested config when the plan lets customers choose (else the server picks the default). */
export function attachOrderOsImage(
  requestedConfig: Record<string, unknown>,
  plan: OrderOsImagePlan | null | undefined,
  osImage: string | null | undefined,
): void {
  delete requestedConfig['osImage'];

  if (isOrderOsImageSelectionEnabled(plan) && osImage?.trim()) {
    requestedConfig['osImage'] = osImage.trim();
  }
}
