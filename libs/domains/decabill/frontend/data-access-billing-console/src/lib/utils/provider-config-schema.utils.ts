export type ProviderConfigFieldScope = 'server' | 'product' | 'internal';

export type ConfigSchemaPropertyType = 'string' | 'number' | 'boolean' | 'object';

export interface ConfigSchemaPropertyDefinition {
  type?: string;
  description?: string;
  enum?: unknown[];
  visible?: boolean;
  scope?: ProviderConfigFieldScope;
  properties?: Record<string, ConfigSchemaPropertyDefinition>;
}

const CONFIG_FIELD_LABEL_OVERRIDES: Record<string, string> = {
  smtp: 'SMTP',
  oidc: 'OpenID Connect',
  saml: 'SAML 2.0',
  git: 'Git',
  apiKey: 'API key',
  staticApiKey: 'Static API key',
  hetznerApiToken: 'Hetzner API token',
  digitaloceanApiToken: 'DigitalOcean API token',
  authenticationMethod: 'Authentication method',
  disableSignup: 'Disable signup',
  issuer: 'Issuer',
  audience: 'Audience',
  frontendClientId: 'Console client ID',
  idpSsoUrl: 'IdP sign-in URL',
  idpCert: 'IdP signing certificate',
  idpIssuer: 'IdP entity ID',
  spEntityId: 'SP entity ID',
  nameIdFormat: 'NameID format',
  emailAttribute: 'Email attribute',
  clientId: 'Client ID',
  clientSecret: 'Client secret',
  repositoryUrl: 'Repository URL',
  setupMode: 'Repository setup',
  commitAuthorName: 'Commit author name',
  commitAuthorEmail: 'Commit author email',
  privateKey: 'Private key',
};

export function getSchemaPropertyType(property: ConfigSchemaPropertyDefinition | undefined): ConfigSchemaPropertyType {
  const type = property?.type;

  if (type === 'number' || type === 'boolean' || type === 'object') {
    return type;
  }

  return 'string';
}

export function isObjectSchemaProperty(property: ConfigSchemaPropertyDefinition | undefined): boolean {
  return getSchemaPropertyType(property) === 'object' && !!property?.properties;
}

export function getObjectSchemaPropertyKeys(property: ConfigSchemaPropertyDefinition | undefined): string[] {
  if (!isObjectSchemaProperty(property)) {
    return [];
  }

  return Object.keys(property?.properties ?? {});
}

export function getNestedSchemaProperty(
  property: ConfigSchemaPropertyDefinition | undefined,
  nestedKey: string,
): ConfigSchemaPropertyDefinition | undefined {
  return property?.properties?.[nestedKey];
}

export function humanizeConfigFieldKey(key: string): string {
  if (CONFIG_FIELD_LABEL_OVERRIDES[key]) {
    return CONFIG_FIELD_LABEL_OVERRIDES[key];
  }

  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim();

  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function isSensitiveConfigFieldKey(key: string): boolean {
  const normalized = key.toLowerCase();

  return (
    normalized.includes('password') ||
    normalized.includes('secret') ||
    normalized.includes('token') ||
    normalized.includes('apikey') ||
    normalized.includes('privatekey')
  );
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

export function getServerProviderConfigKeys(
  schema: Record<string, ConfigSchemaPropertyDefinition> | null | undefined,
  keys: string[],
): string[] {
  return keys.filter((key) => getProviderConfigFieldScope(key, schema?.[key]) === 'server');
}

/**
 * Product-scoped keys the selected integrated stacks read. `productConfigFields` is the union of the stacks'
 * `productConfigFields` (integrated scripts / order provisioning options): the stacks declare which fields apply.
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

export interface PlanProductEnvField {
  key: string;
  label: string;
  description?: string | null;
  configName: string;
}

export function collectPlanProductEnvFields(
  configs: Array<{
    id: string;
    name: string;
    environmentVariables?: Array<{
      key: string;
      label: string;
      description?: string | null;
      useRandomDefault?: boolean;
    }>;
  }>,
  selectedConfigIds: string[],
): PlanProductEnvField[] {
  const selected = new Set(selectedConfigIds);
  const fields = new Map<string, PlanProductEnvField>();

  for (const config of configs) {
    if (!selected.has(config.id)) {
      continue;
    }

    for (const env of config.environmentVariables ?? []) {
      if (env.useRandomDefault) {
        continue;
      }

      if (!fields.has(env.key)) {
        fields.set(env.key, {
          key: env.key,
          label: env.label,
          description: env.description ?? null,
          configName: config.name,
        });
      }
    }
  }

  return [...fields.values()];
}
