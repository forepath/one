import { applyLegacyEnvAliases, LEGACY_SCRIPT_ENV_ALIASES } from './legacy-env-aliases.utils';

describe('applyLegacyEnvAliases', () => {
  it('copies a legacy setting only while the current name is unset', () => {
    const env: NodeJS.ProcessEnv = {
      BILLING_CLOUD_INIT_REMOTE_DELIVERY: 'false',
      BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES: '30',
      BILLING_SCRIPT_PAYLOAD_TTL_MINUTES: '90',
    };
    const applied = applyLegacyEnvAliases(env);

    expect(env['BILLING_SCRIPT_REMOTE_DELIVERY']).toBe('false');
    expect(env['BILLING_SCRIPT_PAYLOAD_TTL_MINUTES']).toBe('90');
    expect(applied).toEqual(['BILLING_CLOUD_INIT_REMOTE_DELIVERY']);
  });

  it('merges legacy plugin lists without duplicates', () => {
    const env: NodeJS.ProcessEnv = {
      DYNAMIC_SCRIPT_MODULES: 'a=@x/a, @x/b',
      DYNAMIC_CLOUD_INIT_MODULES: '@x/b,c=@x/c',
    };

    applyLegacyEnvAliases(env);

    expect(env['DYNAMIC_SCRIPT_MODULES']).toBe('a=@x/a,@x/b,c=@x/c');
  });

  it('leaves the environment untouched without legacy names', () => {
    const env: NodeJS.ProcessEnv = { SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL: '600000' };

    expect(applyLegacyEnvAliases(env)).toEqual([]);
    expect(env).toEqual({ SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL: '600000' });
  });

  it('covers every renamed script setting and the plugin list', () => {
    expect(LEGACY_SCRIPT_ENV_ALIASES.map((alias) => alias.key).sort()).toEqual([
      'BILLING_SCRIPT_PAYLOAD_TTL_MINUTES',
      'BILLING_SCRIPT_REMOTE_DELIVERY',
      'DYNAMIC_SCRIPT_MODULES',
      'SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL',
    ]);
  });
});
