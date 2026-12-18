import { CART_SECRET_PLACEHOLDER } from '@forepath/decabill/frontend/data-access-billing-console';

import type { IntegratedOrderFormConfig } from '../plan-order-configurator/plan-order-requested-config.util';

/**
 * Editing a plan line of the cart in the order wizard: the stored configuration prefills the form. Secret values come
 * back as `CART_SECRET_PLACEHOLDER`; their fields start empty ("Unchanged") and, left empty, send the placeholder back
 * so the stored value is kept.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Dotted paths of every placeholder value (`smtp.password`, `env.API_TOKEN`, ...). */
export function collectSecretPlaceholderPaths(value: unknown, prefix = ''): string[] {
  if (value === CART_SECRET_PLACEHOLDER) {
    return prefix ? [prefix] : [];
  }

  if (!isRecord(value)) {
    return [];
  }

  return Object.entries(value).flatMap(([key, entry]) =>
    collectSecretPlaceholderPaths(entry, prefix ? `${prefix}.${key}` : key),
  );
}

/** Copy with every placeholder replaced by an empty string (what the form fields show). */
export function stripSecretPlaceholders<T>(value: T): T {
  if (value === CART_SECRET_PLACEHOLDER) {
    return '' as T;
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, stripSecretPlaceholders(entry)])) as T;
}

/**
 * Puts the placeholder back for kept secrets the customer left empty. Nested paths are only filled in when their parent
 * object is part of the request (a section the form leaves out stays out).
 */
export function restoreSecretPlaceholders(config: Record<string, unknown>, paths: Iterable<string>): void {
  for (const path of paths) {
    const keys = path.split('.');
    const leaf = keys.pop();
    let parent: Record<string, unknown> | null = config;

    for (const key of keys) {
      const next: unknown = parent?.[key];

      parent = isRecord(next) ? next : null;
    }

    if (!parent || !leaf) {
      continue;
    }

    const current = parent[leaf];

    if (current === undefined || current === null || (typeof current === 'string' && current.trim() === '')) {
      parent[leaf] = CART_SECRET_PLACEHOLDER;
    }
  }
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/**
 * Form state of an integrated stack (agenstra, decabill) from a stored configuration. The service itself comes from
 * the provisioning option; secrets must be stripped before (see `stripSecretPlaceholders`).
 */
export function integratedOrderFormFromRequestedConfig<T extends Omit<IntegratedOrderFormConfig, 'service'>>(
  form: T,
  requested: Record<string, unknown>,
): T {
  const smtp = isRecord(requested['smtp']) ? requested['smtp'] : {};
  const oidc = isRecord(requested['oidc']) ? requested['oidc'] : {};
  const saml = isRecord(requested['saml']) ? requested['saml'] : {};
  const git = isRecord(requested['git']) ? requested['git'] : {};
  const port = Number(smtp['port']);
  const authenticationMethod = requested['authenticationMethod'];
  const setupMode = git['setupMode'];

  return {
    ...form,
    authenticationMethod:
      typeof authenticationMethod === 'string'
        ? (authenticationMethod as IntegratedOrderFormConfig['authenticationMethod'])
        : form.authenticationMethod,
    staticApiKey: text(requested['staticApiKey'], form.staticApiKey),
    disableSignup: typeof requested['disableSignup'] === 'boolean' ? requested['disableSignup'] : form.disableSignup,
    smtp: {
      host: text(smtp['host'], form.smtp.host),
      port: Number.isFinite(port) && port > 0 ? port : form.smtp.port,
      user: text(smtp['user'], form.smtp.user),
      password: text(smtp['password'], form.smtp.password),
      from: text(smtp['from'], form.smtp.from),
    },
    oidc: { ...form.oidc, ...(oidc as Partial<IntegratedOrderFormConfig['oidc']>) },
    saml: { ...form.saml, ...(saml as Partial<IntegratedOrderFormConfig['saml']>) },
    hetznerApiToken: text(requested['hetznerApiToken'], form.hetznerApiToken),
    digitaloceanApiToken: text(requested['digitaloceanApiToken'], form.digitaloceanApiToken),
    git: {
      setupMode: setupMode === 'empty' || setupMode === 'clone' ? setupMode : form.git.setupMode,
      repositoryUrl: text(git['repositoryUrl'], form.git.repositoryUrl),
      username: text(git['username'], form.git.username),
      token: text(git['token'], form.git.token),
      password: text(git['password'], form.git.password),
      privateKey: text(git['privateKey'], form.git.privateKey),
      commitAuthorName: text(git['commitAuthorName'], form.git.commitAuthorName),
      commitAuthorEmail: text(git['commitAuthorEmail'], form.git.commitAuthorEmail),
    },
  };
}

/** Order config keys that are no product fields of an integrated stack (placement, option, custom script). */
const NON_PRODUCT_ORDER_KEYS = new Set([
  'service',
  'scriptId',
  'env',
  'provider',
  'region',
  'location',
  'serverType',
  'osImage',
  'provisioningOptionKey',
]);

/**
 * Product fields a stored order config carries (the fields its stack read when the line was created). Seeds the stack
 * fields of an edited cart line until the provisioning options load and replace them with what the stack declares.
 */
export function productConfigFieldsOfRequestedConfig(requested: Record<string, unknown>): string[] {
  return Object.keys(requested).filter((key) => !NON_PRODUCT_ORDER_KEYS.has(key));
}
