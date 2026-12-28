/** Configuration the order wizard starts with (same shape as the prefill of an edited cart line). */
export interface OrderSelectionFromUrl {
  requestedConfig: Record<string, unknown>;
  addonIds: string[];
  addonConfigs?: Record<string, Record<string, string>>;
}

/** Query params next to `?order=true&plan=<id>` that preselect a configuration. */
export const ORDER_SELECTION_QUERY_PARAMS = [
  'provider',
  'region',
  'serverType',
  'osImage',
  'addons',
  'addonConfigs',
] as const;

const SLUG = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD = /^[A-Z][A-Z0-9_]{0,63}$/;
const MAX_ADDONS = 50;

/**
 * Preselection from the URL (links of a price calculator). Only well-formed ids are taken over; the wizard ignores
 * choices the plan does not offer and the API checks every order again.
 */
export function orderSelectionFromQueryParams(params: Record<string, unknown>): OrderSelectionFromUrl | null {
  const slug = (key: string): string | null => {
    const value = params[key];

    return typeof value === 'string' && SLUG.test(value.trim()) ? value.trim() : null;
  };
  const provider = slug('provider');
  const region = slug('region');
  const serverType = slug('serverType');
  const osImage = slug('osImage');
  const addons = params['addons'];
  const addonIds =
    typeof addons === 'string'
      ? [...new Set(addons.split(',').map((id) => id.trim()))].filter((id) => UUID.test(id)).slice(0, MAX_ADDONS)
      : [];
  const addonConfigs = addonConfigsFromParam(params['addonConfigs'], addonIds);

  if (!provider && !region && !serverType && !osImage && addonIds.length === 0) {
    return null;
  }

  return {
    requestedConfig: {
      ...(provider ? { provider } : {}),
      // Plans name the field `region` or `location`, depending on the provider.
      ...(region ? { region, location: region } : {}),
      ...(serverType ? { serverType } : {}),
      ...(osImage ? { osImage } : {}),
    },
    addonIds,
    ...(Object.keys(addonConfigs).length > 0 ? { addonConfigs } : {}),
  };
}

/** `<add-on id>.<FIELD>.<value>`, comma separated: choices for the order fields of the selected add-ons. */
function addonConfigsFromParam(param: unknown, addonIds: string[]): Record<string, Record<string, string>> {
  const configs: Record<string, Record<string, string>> = {};

  if (typeof param !== 'string') {
    return configs;
  }

  for (const entry of param.split(',').slice(0, MAX_ADDONS)) {
    const [addonId, field, ...rest] = entry.trim().split('.');
    const value = rest.join('.');

    if (addonIds.includes(addonId) && FIELD.test(field ?? '') && SLUG.test(value)) {
      configs[addonId] = { ...configs[addonId], [field]: value };
    }
  }

  return configs;
}
