import { BadRequestException } from '@nestjs/common';

import type { ScriptOrderFieldDto } from '../dto/script-response.dto';
import type { ScriptEnvVariableDefinition } from '../entities/script.entity';

import { generateSecureRandomString, normalizeRandomDefaultLength } from './generate-secure-random.utils';
import { ScriptTemplateContext, interpolateScriptTemplate } from './scripts/template-interpolation.utils';

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;

export type AddonConfigFieldDefinition = Omit<ScriptEnvVariableDefinition, 'hasDefault'> & {
  hasDefault?: boolean;
  /** Module default used when the admin sets none (module config fields only). */
  defaultValue?: string;
};

export interface AddonConfigSchema {
  environmentVariables: ScriptEnvVariableDefinition[];
}

export interface SanitizedAddonConfigResult {
  configSchema: AddonConfigSchema;
  configDefaultValues: Record<string, string>;
}

export function parseAddonConfigFields(
  schema: Record<string, unknown> | null | undefined,
): AddonConfigFieldDefinition[] {
  const raw = schema?.['environmentVariables'];

  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((item): item is AddonConfigFieldDefinition => Boolean(item) && typeof item === 'object');
}

export function sanitizeAddonConfigFields(
  defs: AddonConfigFieldDefinition[] | undefined,
  defaultValues: Record<string, string> | undefined,
): SanitizedAddonConfigResult {
  const sanitizedDefaults: Record<string, string> = {};
  const seenKeys = new Set<string>();
  const environmentVariables: ScriptEnvVariableDefinition[] = [];

  for (const raw of defs ?? []) {
    const key = raw.key?.trim() ?? '';
    const label = raw.label?.trim() ?? '';

    if (!key || !label) {
      continue;
    }

    if (!ENV_KEY_PATTERN.test(key)) {
      throw new BadRequestException(`Invalid addon config key "${key}": must match ${ENV_KEY_PATTERN.source}`);
    }

    if (seenKeys.has(key)) {
      throw new BadRequestException(`Duplicate addon config key: ${key}`);
    }

    seenKeys.add(key);

    const useRandomDefault = raw.useRandomDefault === true;
    const defaultValue = useRandomDefault
      ? undefined
      : defaultValues?.[key]?.trim() || raw.defaultValue?.trim() || undefined;

    environmentVariables.push({
      key,
      label,
      description: raw.description?.trim() || undefined,
      showInOrderForm: raw.showInOrderForm === true,
      hasDefault: Boolean(defaultValue) || useRandomDefault,
      ...(useRandomDefault
        ? {
            useRandomDefault: true,
            randomDefaultLength: normalizeRandomDefaultLength(raw.randomDefaultLength),
            randomDefaultSpecialChars: raw.randomDefaultSpecialChars === true,
          }
        : {}),
      ...(raw.options?.length ? { options: raw.options.map(({ value, label }) => ({ value, label })) } : {}),
    });

    if (defaultValue) {
      sanitizedDefaults[key] = defaultValue;
    }
  }

  for (const [key, value] of Object.entries(defaultValues ?? {})) {
    if (!seenKeys.has(key) && value?.trim()) {
      throw new BadRequestException(`Default value provided for unknown addon config key: ${key}`);
    }
  }

  return {
    configSchema: { environmentVariables },
    configDefaultValues: sanitizedDefaults,
  };
}

/**
 * The customer's non-empty values. Refuses fields that are unknown or not part of the order form (those belong to the
 * admin) and values outside a field's fixed choices.
 */
export function requestedAddonConfigValues(
  fields: ScriptEnvVariableDefinition[],
  requestedConfig: Record<string, unknown> | undefined,
): Record<string, string> {
  const declared = new Map(fields.map((def) => [def.key, def]));
  const entries: Array<[string, string]> = [];

  for (const [key, value] of Object.entries(requestedConfig ?? {})) {
    const def = declared.get(key);

    if (!def?.showInOrderForm) {
      throw new BadRequestException(`Unknown addon config key: ${key}`);
    }

    const strValue = value === undefined || value === null ? '' : String(value).trim();

    if (strValue.length === 0) {
      continue;
    }

    if (def.options?.length && !def.options.some((option) => option.value === strValue)) {
      throw new BadRequestException(
        `Invalid value for addon config ${key}: use ${def.options.map((option) => option.value).join(', ')}`,
      );
    }

    // Client keys never reach an object's prototype: the key is the declared one and the result is built from entries
    // (defined, never assigned through a setter).
    entries.push([def.key, strValue]);
  }

  return Object.fromEntries(entries);
}

/**
 * Checks the add-on settings of an order before anything is written; with `complete`, required settings must be there
 * too. Add-ons without fields ignore settings, as when they are stored.
 */
export function assertAddonConfigsValid(
  addons: Array<{ id: string; configSchema?: unknown; configDefaultValues?: Record<string, string> | null }>,
  addonConfigs: Record<string, Record<string, string>> | undefined,
  options?: { complete?: boolean },
): void {
  for (const addon of addons) {
    const fields = parseAddonConfigFields(addon.configSchema as never) as ScriptEnvVariableDefinition[];

    if (fields.length === 0) {
      continue;
    }

    if (options?.complete) {
      resolveAddonConfigValues(fields, addon.configDefaultValues ?? undefined, addonConfigs?.[addon.id]);
    } else {
      requestedAddonConfigValues(fields, addonConfigs?.[addon.id]);
    }
  }
}

/**
 * Merge order: admin defaults → customer overrides (allowlisted) → random fill → require all keys.
 */
export function resolveAddonConfigValues(
  fields: ScriptEnvVariableDefinition[],
  adminDefaults: Record<string, string> | undefined,
  requestedConfig: Record<string, unknown> | undefined,
): Record<string, string> {
  const resolved: Record<string, string> = {};

  for (const def of fields) {
    const defaultValue = adminDefaults?.[def.key]?.trim();

    if (defaultValue) {
      resolved[def.key] = defaultValue;
    }
  }

  Object.assign(resolved, requestedAddonConfigValues(fields, requestedConfig));

  for (const def of fields) {
    const currentValue = resolved[def.key];

    if ((!currentValue || currentValue.trim().length === 0) && def.useRandomDefault) {
      resolved[def.key] = generateSecureRandomString(
        normalizeRandomDefaultLength(def.randomDefaultLength),
        def.randomDefaultSpecialChars === true,
      );
    }
  }

  const missing: string[] = [];

  for (const def of fields) {
    const value = resolved[def.key];

    if (!value || value.trim().length === 0) {
      missing.push(def.key);
    }
  }

  if (missing.length > 0) {
    throw new BadRequestException(`Missing required addon config values: ${missing.join(', ')}`);
  }

  return resolved;
}

export function getAddonOrderFields(
  fields: ScriptEnvVariableDefinition[],
  adminDefaults?: Record<string, string> | null,
): ScriptOrderFieldDto[] {
  return fields
    .filter((def) => def.showInOrderForm)
    .map((def) => ({
      key: def.key,
      label: def.label,
      description: def.description ?? null,
      required: !def.hasDefault,
      hasDefault: def.hasDefault === true,
      ...(def.options?.length
        ? {
            options: def.options,
            ...(def.options.some((option) => option.value === adminDefaults?.[def.key])
              ? { defaultValue: adminDefaults?.[def.key] }
              : {}),
          }
        : {}),
    }));
}

export function mergeAddonDefaultValues(
  existing: Record<string, string> | undefined,
  incoming: Record<string, string> | undefined,
  allowedKeys: Set<string>,
): Record<string, string> {
  const merged: Record<string, string> = { ...(existing ?? {}) };

  for (const [key, value] of Object.entries(incoming ?? {})) {
    if (!allowedKeys.has(key)) {
      if (value?.trim()) {
        throw new BadRequestException(`Default value provided for unknown addon config key: ${key}`);
      }

      continue;
    }

    const trimmed = value?.trim() ?? '';

    if (trimmed.length === 0) {
      delete merged[key];
    } else {
      merged[key] = trimmed;
    }
  }

  return merged;
}

export function interpolateAddonScriptTemplate(
  scriptTemplate: string,
  env: Record<string, string>,
  allowedEnvKeys: string[],
): string {
  const context: ScriptTemplateContext = {
    hostname: 'addon-host',
    fqdn: 'addon-host.example.com',
    workDir: '/opt/addon',
    sshPublicKey: '',
    dockerImage: '',
    containerPort: 0,
    hostPort: 0,
    environment: env,
  };

  return interpolateScriptTemplate(scriptTemplate, context, allowedEnvKeys, 'shell');
}

export function assertAddonConfigsMatchSelection(
  addonIds: string[],
  addonConfigs: Record<string, Record<string, string>> | undefined,
): void {
  if (!addonConfigs) {
    return;
  }

  const selected = new Set(addonIds);

  for (const addonId of Object.keys(addonConfigs)) {
    if (!selected.has(addonId)) {
      throw new BadRequestException(`addonConfigs includes addon ${addonId} which is not in addonIds`);
    }
  }
}
