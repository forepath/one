export type ProviderConfigFieldScope = 'server' | 'product' | 'internal';

export interface ConfigSchemaPropertyDefinition {
  type?: string;
  description?: string;
  enum?: unknown[];
  visible?: boolean;
  scope?: ProviderConfigFieldScope;
  properties?: Record<string, unknown>;
}

const INTERNAL_PROVIDER_KEYS = new Set(['service', 'scriptId', 'scriptIds', 'provisioningOptions']);

export function getProviderConfigFieldScope(
  key: string,
  property: ConfigSchemaPropertyDefinition | undefined,
): ProviderConfigFieldScope {
  if (property?.scope === 'server' || property?.scope === 'product' || property?.scope === 'internal') {
    return property.scope;
  }

  if (INTERNAL_PROVIDER_KEYS.has(key)) {
    return 'internal';
  }

  if (property?.visible === false) {
    return 'product';
  }

  return 'server';
}

export function isProviderConfigPropertyVisible(property: ConfigSchemaPropertyDefinition | undefined): boolean {
  return getProviderConfigFieldScope('', property) === 'server';
}

export function splitProviderConfigPropertyKeys(
  schema: Record<string, ConfigSchemaPropertyDefinition> | null | undefined,
  keys: string[],
): { visibleKeys: string[]; collapsedKeys: string[] } {
  const visibleKeys: string[] = [];
  const collapsedKeys: string[] = [];

  for (const key of keys) {
    if (getProviderConfigFieldScope(key, schema?.[key]) === 'server') {
      visibleKeys.push(key);
    } else if (getProviderConfigFieldScope(key, schema?.[key]) === 'product') {
      collapsedKeys.push(key);
    }
  }

  return { visibleKeys, collapsedKeys };
}

export function getServerProviderConfigKeys(
  schema: Record<string, ConfigSchemaPropertyDefinition> | null | undefined,
  keys: string[],
): string[] {
  return keys.filter((key) => getProviderConfigFieldScope(key, schema?.[key]) === 'server');
}

/**
 * Product-scoped keys a set of stacks reads. `productConfigFields` is the union of the selected stacks'
 * `productConfigFields` (IntegratedStackModule): which product fields apply is declared by the stacks, not the schema.
 */
export function getProductProviderConfigKeys(
  schema: Record<string, ConfigSchemaPropertyDefinition> | null | undefined,
  keys: string[],
  productConfigFields: readonly string[],
): string[] {
  if (productConfigFields.length === 0) {
    return [];
  }

  const fields = new Set(productConfigFields);

  return keys.filter((key) => getProviderConfigFieldScope(key, schema?.[key]) === 'product' && fields.has(key));
}

/**
 * Marks provider schema properties with server/product scope for the billing console plan editor.
 * Product fields apply to the stacks that declare them in `productConfigFields`.
 */
export function applyProviderConfigFieldScopes(
  properties: Record<string, Record<string, unknown>>,
  serverKeys: string[],
): Record<string, Record<string, unknown>> {
  const serverSet = new Set(serverKeys);

  return Object.fromEntries(
    Object.entries(properties).map(([key, prop]) => {
      if (serverSet.has(key)) {
        return [key, { ...prop, scope: 'server', visible: true }];
      }

      if (INTERNAL_PROVIDER_KEYS.has(key)) {
        return [key, { ...prop, scope: 'internal', visible: false }];
      }

      // Which stacks read a product field is declared by the stacks (`productConfigFields`).
      return [key, { ...prop, scope: 'product', visible: false }];
    }),
  );
}

/** @deprecated Use applyProviderConfigFieldScopes */
export function applyProviderFieldVisibility(
  properties: Record<string, Record<string, unknown>>,
  visibleKeys: string[],
): Record<string, Record<string, unknown>> {
  return applyProviderConfigFieldScopes(properties, visibleKeys);
}
