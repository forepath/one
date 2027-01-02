import { NETWORK_IPS_PROTECTION_KEYS } from '../constants/network-presets.constants';
import type { IpsProtectionForm, IpsSettingsForm } from '../types/network-preset-forms.types';
import type {
  NetworkIpsConfig,
  NetworkIpsProtectionKey,
  NetworkIpsSettingsInput,
} from '../types/network-presets.types';

import { looksLikeAddress } from './network-inputs.utils';

const MAX_RETRIES = 1000;
const MIN_SECONDS = 60;
const MAX_SECONDS = 31_536_000;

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

const seconds = (minutes: string | number): number => Math.round(Number(minutes) * 60);
const isEmpty = (value: string | number | null | undefined): boolean => String(value ?? '').trim() === '';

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
