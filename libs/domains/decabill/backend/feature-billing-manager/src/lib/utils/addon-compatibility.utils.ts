import { addonModuleKindsOf, providerKindOf } from '@forepath/decabill/backend/util-contributor-host';

export interface AddonProviderCompatibility {
  compatibleProviders: string[];
  moduleKey?: string | null;
}

/**
 * Add-ons work with the service kinds of their module (scripts: servers); an empty `compatibleProviders` means all
 * addon-capable providers of those kinds.
 */
export function isAddonCompatibleWithProvider(
  addon: AddonProviderCompatibility,
  providerId: string | null | undefined,
): boolean {
  const trimmed = providerId?.trim();

  if (!trimmed) {
    return addon.compatibleProviders.length === 0;
  }

  return (
    addonModuleKindsOf(addon.moduleKey).includes(providerKindOf(trimmed)) &&
    (addon.compatibleProviders.length === 0 || addon.compatibleProviders.includes(trimmed))
  );
}

export function partitionAddonsByProviderCompatibility<T extends AddonProviderCompatibility>(
  addons: T[],
  providerId: string | null | undefined,
): { compatible: T[]; incompatible: T[] } {
  const compatible: T[] = [];
  const incompatible: T[] = [];

  for (const addon of addons) {
    if (isAddonCompatibleWithProvider(addon, providerId)) {
      compatible.push(addon);
    } else {
      incompatible.push(addon);
    }
  }

  return { compatible, incompatible };
}
