import { looksLikeAddress, looksLikePort } from './network-manager-tab/network-manager-tab.utils';
import type { NetworkFamily, NetworkRuleAction, NetworkRuleProtocol } from './network-manager.types';
import {
  NETWORK_IPS_PROTECTION_KEYS,
  type NetworkIpsConfig,
  type NetworkIpsMode,
  type NetworkIpsProtectionKey,
  type NetworkIpsSettingsInput,
  type NetworkPreset,
  type NetworkPresetRule,
  type NetworkPresetRuleInput,
} from './network-presets.types';

/** Same limits as the API. */
export const MAX_IPS_ALLOWLIST = 100;
export const MAX_PRESET_RULES = 100;
const MAX_RETRIES = 1000;
const MIN_SECONDS = 60;
const MAX_SECONDS = 31_536_000;

/** Form row of a protection that is on; times in minutes. */
export interface IpsProtectionForm {
  key: NetworkIpsProtectionKey;
  maxRetries: string | number;
  findMinutes: string | number;
  /** Empty: blocked until it is unblocked. */
  banMinutes: string | number;
}

export interface IpsSettingsForm {
  mode: NetworkIpsMode;
  protections: IpsProtectionForm[];
  allowlist: Array<{ value: string }>;
}

export interface PresetRuleForm {
  id: string | null;
  enabled: boolean;
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  port: string;
  source: string;
  destination: string;
  inInterface: string;
  family: NetworkFamily | 'both';
  comment: string;
}

export interface PresetForm {
  name: string;
  description: string;
  /** Admins: the customer; empty = provided to every customer. */
  userId: string;
  rules: PresetRuleForm[];
  ips: IpsSettingsForm;
}

/** Values a protection starts with (the defaults of the API). */
export function newProtection(key: NetworkIpsProtectionKey): IpsProtectionForm {
  if (key === 'recidive') return { key, maxRetries: 5, findMinutes: 1440, banMinutes: 10_080 };

  return { key, maxRetries: key.endsWith('-scan') ? 10 : 5, findMinutes: 10, banMinutes: 60 };
}

export function ipsForm(config: NetworkIpsConfig | null): IpsSettingsForm {
  if (!config)
    return { mode: 'detect', protections: [newProtection('sshd'), newProtection('recidive')], allowlist: [] };

  return {
    mode: config.mode,
    protections: config.protections
      .filter((protection) => protection.enabled)
      .map((protection) => ({
        key: protection.key,
        maxRetries: protection.maxRetries,
        findMinutes: protection.findTime / 60,
        banMinutes: protection.banTime < 0 ? '' : protection.banTime / 60,
      })),
    allowlist: config.allowlist.map((value) => ({ value })),
  };
}

const seconds = (minutes: string | number) => Math.round(Number(minutes) * 60);
const isEmpty = (value: string | number | null | undefined) => String(value ?? '').trim() === '';

function validSeconds(minutes: string | number): boolean {
  const value = seconds(minutes);

  return !isEmpty(minutes) && Number.isFinite(value) && value >= MIN_SECONDS && value <= MAX_SECONDS;
}

export function isProtectionValid(row: IpsProtectionForm): boolean {
  const retries = Number(row.maxRetries);

  return (
    Number.isInteger(retries) &&
    retries >= 1 &&
    retries <= MAX_RETRIES &&
    validSeconds(row.findMinutes) &&
    (isEmpty(row.banMinutes) || validSeconds(row.banMinutes))
  );
}

export function isAllowlistValid(form: Pick<IpsSettingsForm, 'allowlist'>): boolean {
  return form.allowlist.every((row) => !row.value.trim() || looksLikeAddress(row.value));
}

export function isIpsFormValid(form: IpsSettingsForm): boolean {
  const keys = form.protections.map((row) => row.key);

  return (
    new Set(keys).size === keys.length &&
    form.protections.every((row) => isProtectionValid(row)) &&
    isAllowlistValid(form)
  );
}

export function allowlistValues(form: Pick<IpsSettingsForm, 'allowlist'>): string[] {
  return form.allowlist.map((row) => row.value.trim()).filter(Boolean);
}

/** Every protection is sent: the ones that are not in the list are switched off (and keep their values). */
export function ipsSettings(form: IpsSettingsForm): NetworkIpsSettingsInput {
  const rows = new Map(form.protections.map((row) => [row.key, row]));

  return {
    mode: form.mode,
    protections: NETWORK_IPS_PROTECTION_KEYS.map((key) => {
      const row = rows.get(key);

      return (
        row
          ? {
              key,
              enabled: true,
              maxRetries: Number(row.maxRetries),
              findTime: seconds(row.findMinutes),
              banTime: isEmpty(row.banMinutes) ? -1 : seconds(row.banMinutes),
            }
          : { key, enabled: false }
      ) as NonNullable<NetworkIpsSettingsInput['protections']>[number];
    }),
    allowlist: allowlistValues(form),
  };
}

export function newPresetRule(): PresetRuleForm {
  return {
    id: null,
    enabled: true,
    action: 'allow',
    protocol: 'tcp',
    port: '',
    source: '',
    destination: '',
    inInterface: '',
    family: 'both',
    comment: '',
  };
}

function ruleForm(rule: NetworkPresetRule): PresetRuleForm {
  return {
    id: rule.id,
    enabled: rule.enabled,
    action: rule.action,
    protocol: rule.protocol,
    port: rule.port ?? '',
    source: rule.source ?? '',
    destination: rule.destination ?? '',
    inInterface: rule.inInterface ?? '',
    family: rule.family,
    comment: rule.comment ?? '',
  };
}

export function hasPort(rule: Pick<PresetRuleForm, 'protocol'>): boolean {
  return rule.protocol === 'tcp' || rule.protocol === 'udp';
}

/** The family follows from an address; only rules without one choose it. */
export function choosesFamily(rule: Pick<PresetRuleForm, 'source' | 'destination'>): boolean {
  return !rule.source.trim() && !rule.destination.trim();
}

export function isPresetRuleValid(rule: PresetRuleForm): boolean {
  return (
    (!hasPort(rule) || !rule.port.trim() || looksLikePort(rule.port)) &&
    [rule.source, rule.destination].every((value) => !value.trim() || looksLikeAddress(value))
  );
}

export function presetRuleInput(rule: PresetRuleForm): NetworkPresetRuleInput {
  const text = (key: 'source' | 'destination' | 'inInterface' | 'comment') =>
    rule[key].trim() ? { [key]: rule[key].trim() } : {};

  return {
    ...(rule.id ? { id: rule.id } : {}),
    enabled: rule.enabled,
    action: rule.action,
    protocol: rule.protocol,
    ...(hasPort(rule) && rule.port.trim() ? { port: rule.port.trim() } : {}),
    ...text('source'),
    ...text('destination'),
    ...text('inInterface'),
    ...(choosesFamily(rule) ? { family: rule.family } : {}),
    ...text('comment'),
  };
}

export function presetForm(preset: NetworkPreset | null): PresetForm {
  return {
    name: preset?.name ?? '',
    description: preset?.description ?? '',
    userId: preset?.userId ?? '',
    rules: (preset?.rules ?? []).map(ruleForm),
    ips: ipsForm(preset?.ips ?? null),
  };
}

/** Switches that differ from the preset: only these are stored for the service. */
export function overridesFor(
  entries: ReadonlyArray<{ ref: string; enabled: boolean }>,
  selected: readonly string[],
): Record<string, boolean> {
  return Object.fromEntries(
    entries
      .map(({ ref, enabled }) => ({ ref, enabled, wanted: selected.includes(ref) }))
      .filter(({ enabled, wanted }) => enabled !== wanted)
      .map(({ ref, wanted }) => [ref, wanted]),
  );
}
