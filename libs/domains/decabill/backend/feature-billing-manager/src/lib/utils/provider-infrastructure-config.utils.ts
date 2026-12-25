const INFRASTRUCTURE_CONFIG_KEYS = [
  'firewallId',
  'diskSizeGb',
  'securityGroupId',
  'subnetId',
  'networkSecurityGroupId',
] as const;

/** Infrastructure settings of the plan passed to the provider module when a server is created (unset ones left out). */
export function resolveProviderInfrastructureConfig(config: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    INFRASTRUCTURE_CONFIG_KEYS.flatMap((key) => {
      const value = typeof config[key] === 'string' ? (config[key] as string).trim() : config[key];

      return value === undefined || value === null || value === '' ? [] : [[key, value]];
    }),
  );
}
