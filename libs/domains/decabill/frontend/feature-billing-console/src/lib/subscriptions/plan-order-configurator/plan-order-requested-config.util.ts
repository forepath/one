import type { ScriptOrderField } from '@forepath/decabill/frontend/data-access-billing-console';
import type { PlanAddonOptionDto } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY,
  LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Integrated stack key (first-party or externally loaded), `custom` (admin script) or `none` (bare server). */
export type IntegratedOrderService = string;

export type IntegratedOrderAuthMethod = 'users' | 'api-key' | 'oidc' | 'saml';

/** What the selected integrated stack reads: product fields and authentication methods (order provisioning option). */
export interface IntegratedOrderStackFields {
  productConfigFields: readonly string[];
  authenticationMethods: readonly IntegratedOrderAuthMethod[];
}

/** OIDC settings of a provisioned instance (API resource server + console public client). */
export interface IntegratedOrderOidcConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** Required token audience (OIDC_AUDIENCE); needed unless a separate console client ID is set. */
  audience: string;
  /** Optional public client of the console; defaults to clientId. */
  frontendClientId: string;
}

/** SAML identity provider settings of a provisioned instance (the API is the service provider). */
export interface IntegratedOrderSamlConfig {
  idpSsoUrl: string;
  idpCert: string;
  idpIssuer: string;
  spEntityId: string;
  nameIdFormat: string;
  emailAttribute: string;
}

/** Whether the selected stack supports the auth method (as declared by the stack, e.g. manager: api-key and oidc). */
export function isOrderAuthMethodSupported(
  stack: Pick<IntegratedOrderStackFields, 'authenticationMethods'>,
  method: IntegratedOrderAuthMethod,
): boolean {
  return stack.authenticationMethods.includes(method);
}

/** Whether the selected stack reads the product field (as declared by the stack). */
export function orderStackReadsField(
  stack: Pick<IntegratedOrderStackFields, 'productConfigFields'>,
  field: string,
): boolean {
  return stack.productConfigFields.includes(field);
}

/** The auth method to keep for a stack: the current one when supported, else the stack's first supported method. */
export function supportedOrderAuthMethod(
  stack: Pick<IntegratedOrderStackFields, 'authenticationMethods'>,
  current: IntegratedOrderAuthMethod,
): IntegratedOrderAuthMethod {
  if (stack.authenticationMethods.length === 0 || isOrderAuthMethodSupported(stack, current)) {
    return current;
  }

  return stack.authenticationMethods[0];
}

export function createDefaultOidcOrderConfig(): IntegratedOrderOidcConfig {
  return { issuer: '', clientId: '', clientSecret: '', audience: '', frontendClientId: '' };
}

export function createDefaultSamlOrderConfig(): IntegratedOrderSamlConfig {
  return { idpSsoUrl: '', idpCert: '', idpIssuer: '', spEntityId: '', nameIdFormat: '', emailAttribute: '' };
}

function trimmedFields<T extends object>(value: T, required: (keyof T)[]): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, raw] of Object.entries(value)) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';

    if (trimmed || required.includes(key as keyof T)) {
      result[key] = trimmed;
    }
  }

  return result;
}

/**
 * Identity provider part of the requested config: `oidc` / `saml` objects (empty optional fields omitted).
 */
export function buildOrderAuthProviderConfig(cfg: {
  authenticationMethod: IntegratedOrderAuthMethod;
  oidc: IntegratedOrderOidcConfig;
  saml: IntegratedOrderSamlConfig;
}): Record<string, unknown> {
  if (cfg.authenticationMethod === 'oidc') {
    return { oidc: trimmedFields(cfg.oidc, ['issuer', 'clientId', 'clientSecret']) };
  }

  if (cfg.authenticationMethod === 'saml') {
    return { saml: trimmedFields(cfg.saml, ['idpSsoUrl', 'idpCert', 'idpIssuer']) };
  }

  return {};
}

export interface IntegratedOrderFormConfig extends IntegratedOrderStackFields {
  service: IntegratedOrderService;
  authenticationMethod: IntegratedOrderAuthMethod;
  staticApiKey: string;
  disableSignup: boolean;
  smtp: { host: string; port: number; user: string; password: string; from: string };
  oidc: IntegratedOrderOidcConfig;
  saml: IntegratedOrderSamlConfig;
  hetznerApiToken: string;
  digitaloceanApiToken: string;
  git: {
    setupMode: 'clone' | 'empty';
    repositoryUrl: string;
    username: string;
    token: string;
    password: string;
    privateKey: string;
    commitAuthorName: string;
    commitAuthorEmail: string;
  };
}

export function createDefaultIntegratedOrderConfig(): IntegratedOrderFormConfig {
  return {
    service: LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
    // Filled from the selected order provisioning option (what the stack declares).
    productConfigFields: [],
    authenticationMethods: [],
    authenticationMethod: 'users',
    staticApiKey: '',
    disableSignup: false,
    smtp: {
      host: 'mailhog',
      port: 1025,
      user: '',
      password: '',
      from: 'noreply@localhost',
    },
    oidc: createDefaultOidcOrderConfig(),
    saml: createDefaultSamlOrderConfig(),
    hetznerApiToken: '',
    digitaloceanApiToken: '',
    git: {
      setupMode: 'clone',
      repositoryUrl: '',
      username: '',
      token: '',
      password: '',
      privateKey: '',
      commitAuthorName: '',
      commitAuthorEmail: '',
    },
  };
}

export interface BuildPlanOrderRequestedConfigParams {
  integrated: IntegratedOrderFormConfig;
  customOrderFields: ScriptOrderField[];
  customEnv: Record<string, string>;
  provisioningOptionKey: string;
  showProvisioningPicker: boolean;
  provisioningProvider: string;
  hasProviderSelection: boolean;
  geographyFieldKey: 'region' | 'location' | null;
  provisioningLocation: string;
  provisioningServerType: string;
  /** Chosen OS image; pass it only when the plan lets customers choose (else the server picks the default). */
  osImage?: string | null;
  /** Customer cloud account the service runs in (plans that allow customer cloud accounts); empty: platform. */
  customerCloudAccountId?: string | null;
}

export function buildPlanOrderRequestedConfig(params: BuildPlanOrderRequestedConfigParams): Record<string, unknown> {
  const requestedConfig = buildServiceRequestedConfig(params);
  const osImage = params.osImage?.trim();

  if (osImage) {
    requestedConfig['osImage'] = osImage;
  }

  attachCustomerCloudAccount(requestedConfig, params.customerCloudAccountId);

  return requestedConfig;
}

/** Sets (or removes) the chosen customer cloud account of an order's requested config. */
export function attachCustomerCloudAccount(
  requestedConfig: Record<string, unknown>,
  accountId: string | null | undefined,
): Record<string, unknown> {
  const id = accountId?.trim();

  if (id) {
    requestedConfig[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY] = id;
  } else {
    delete requestedConfig[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY];
  }

  return requestedConfig;
}

function buildServiceRequestedConfig(params: BuildPlanOrderRequestedConfigParams): Record<string, unknown> {
  const cfg = params.integrated;

  if (cfg.service === 'custom') {
    const env: Record<string, string> = {};

    for (const field of params.customOrderFields) {
      const value = (params.customEnv[field.key] ?? '').trim();

      if (value || field.required) {
        env[field.key] = value;
      }
    }

    const requestedConfig: Record<string, unknown> = {
      service: 'custom',
      env,
    };

    attachOrderProvider(requestedConfig, params);
    attachGeography(requestedConfig, params);
    attachServerType(requestedConfig, params.provisioningServerType);
    attachProvisioningOptionKey(requestedConfig, params);

    return requestedConfig;
  }

  if (cfg.service === 'none') {
    // Bare server: no product stack, so no stack-specific settings are sent.
    const requestedConfig: Record<string, unknown> = { service: 'none' };

    attachOrderProvider(requestedConfig, params);
    attachGeography(requestedConfig, params);
    attachServerType(requestedConfig, params.provisioningServerType);
    attachProvisioningOptionKey(requestedConfig, params);

    return requestedConfig;
  }

  // Integrated stack: only the product fields the stack declares (order provisioning option) are sent.
  const reads = (field: string) => orderStackReadsField(cfg, field);
  const requestedConfig: Record<string, unknown> = { service: cfg.service };

  if (reads('authenticationMethod')) {
    requestedConfig['authenticationMethod'] = cfg.authenticationMethod;
  }

  if (reads('smtp')) {
    requestedConfig['smtp'] = { ...cfg.smtp };
  }

  attachOrderProvider(requestedConfig, params);

  if (reads('disableSignup')) {
    requestedConfig['disableSignup'] = cfg.disableSignup;
  }

  if (reads('staticApiKey') && cfg.authenticationMethod === 'api-key' && cfg.staticApiKey.trim()) {
    requestedConfig['staticApiKey'] = cfg.staticApiKey.trim();
  }

  const authProvider = buildOrderAuthProviderConfig(cfg);

  for (const [field, value] of Object.entries(authProvider)) {
    if (reads(field)) {
      requestedConfig[field] = value;
    }
  }

  if (reads('hetznerApiToken') && cfg.hetznerApiToken.trim()) {
    requestedConfig['hetznerApiToken'] = cfg.hetznerApiToken.trim();
  }

  if (reads('digitaloceanApiToken') && cfg.digitaloceanApiToken.trim()) {
    requestedConfig['digitaloceanApiToken'] = cfg.digitaloceanApiToken.trim();
  }

  attachGeography(requestedConfig, params);
  attachServerType(requestedConfig, params.provisioningServerType);

  if (reads('git')) {
    const gitSetupMode = cfg.git.setupMode ?? 'clone';
    const hasGitCloneFields =
      cfg.git.repositoryUrl.trim() !== '' ||
      cfg.git.username.trim() !== '' ||
      cfg.git.token.trim() !== '' ||
      cfg.git.password.trim() !== '' ||
      cfg.git.privateKey.trim() !== '' ||
      cfg.git.commitAuthorName.trim() !== '' ||
      cfg.git.commitAuthorEmail.trim() !== '';

    if (gitSetupMode === 'empty' || hasGitCloneFields) {
      requestedConfig['git'] = {
        setupMode: gitSetupMode,
        ...(gitSetupMode === 'clone'
          ? {
              repositoryUrl: cfg.git.repositoryUrl.trim() || undefined,
              username: cfg.git.username.trim() || undefined,
              token: cfg.git.token.trim() || undefined,
              password: cfg.git.password.trim() || undefined,
              privateKey: cfg.git.privateKey.trim() || undefined,
              commitAuthorName: cfg.git.commitAuthorName.trim() || undefined,
              commitAuthorEmail: cfg.git.commitAuthorEmail.trim() || undefined,
            }
          : {}),
      };
    }
  }

  attachProvisioningOptionKey(requestedConfig, params);

  return requestedConfig;
}

export function buildPlanOrderAddonConfigs(
  addonIds: Set<string>,
  addons: PlanAddonOptionDto[],
  addonConfigs: Record<string, Record<string, string>>,
): Record<string, Record<string, string>> | undefined {
  const result: Record<string, Record<string, string>> = {};

  for (const addonId of addonIds) {
    const addon = addons.find((entry) => entry.id === addonId);

    if (!addon?.orderFields?.length) {
      continue;
    }

    const env: Record<string, string> = {};

    for (const field of addon.orderFields) {
      const value = (addonConfigs[addonId]?.[field.key] ?? '').trim();

      if (value || field.required) {
        env[field.key] = value;
      }
    }

    if (Object.keys(env).length > 0) {
      result[addonId] = env;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function attachProvisioningOptionKey(
  requestedConfig: Record<string, unknown>,
  params: BuildPlanOrderRequestedConfigParams,
): void {
  if (params.showProvisioningPicker && params.provisioningOptionKey.trim()) {
    requestedConfig['provisioningOptionKey'] = params.provisioningOptionKey.trim();
  }
}

function attachOrderProvider(
  requestedConfig: Record<string, unknown>,
  params: BuildPlanOrderRequestedConfigParams,
): void {
  if (params.hasProviderSelection && params.provisioningProvider.trim()) {
    requestedConfig['provider'] = params.provisioningProvider.trim();
  }
}

function attachGeography(requestedConfig: Record<string, unknown>, params: BuildPlanOrderRequestedConfigParams): void {
  if (params.geographyFieldKey && params.provisioningLocation.trim()) {
    requestedConfig[params.geographyFieldKey] = params.provisioningLocation.trim();
  }
}

function attachServerType(requestedConfig: Record<string, unknown>, serverType: string): void {
  if (serverType.trim()) {
    requestedConfig['serverType'] = serverType.trim();
  }
}
