import type { NetworkFirewallPresetSpec, NetworkPresetSpec } from '../../types/network-presets.types';

export function isFirewallPresetSpec(spec: NetworkPresetSpec): spec is NetworkFirewallPresetSpec {
  return 'rules' in spec;
}
