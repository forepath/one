import { ipsProtectionLabel } from '../labels/network-ips.labels';
import { presetRuleLabel } from '../labels/network-presets.labels';
import type { NetworkPresetEntry, NetworkServicePreset } from '../types/network-presets.types';

/** What can be switched per service: rules of a firewall preset, protections of an IDS / IPS preset. */
export function listPresetEntries(preset: NetworkServicePreset | null): NetworkPresetEntry[] {
  if (preset?.rules) {
    return preset.rules.map((rule) => ({ ref: rule.id, enabled: rule.enabled, label: presetRuleLabel(rule) }));
  }

  return (preset?.ips?.protections ?? []).map(({ key, enabled }) => ({
    ref: key,
    enabled,
    label: ipsProtectionLabel(key),
  }));
}

/** Entries that are on for the service, with what was switched there. */
export function listEnabledEntries(preset: NetworkServicePreset): string[] {
  return listPresetEntries(preset)
    .filter(({ ref, enabled }) => preset.overrides[ref] ?? enabled)
    .map(({ ref }) => ref);
}
