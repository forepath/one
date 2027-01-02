import { isFirewallPresetSpec } from './preset-specs.utils';

it('tells firewall presets from IDS / IPS presets', () => {
  expect(isFirewallPresetSpec({ rules: [] })).toBe(true);
  expect(isFirewallPresetSpec({ mode: 'detect', protections: [], allowlist: [] })).toBe(false);
});
