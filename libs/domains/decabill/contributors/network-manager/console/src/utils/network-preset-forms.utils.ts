import type { PresetForm, PresetRuleForm } from '../types/network-preset-forms.types';
import type { NetworkPreset, NetworkPresetRule, NetworkPresetRuleInput } from '../types/network-presets.types';

import { looksLikeAddress, looksLikePort } from './network-inputs.utils';
import { ipsForm } from './network-ips-form.utils';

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
  const text = (key: 'source' | 'destination' | 'inInterface' | 'comment'): { [x: string]: string } =>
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
