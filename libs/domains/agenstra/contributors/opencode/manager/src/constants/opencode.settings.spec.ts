import { OPENCODE_SETTINGS } from './opencode.settings';

describe('OPENCODE_SETTINGS', () => {
  const { values } = OPENCODE_SETTINGS;
  const set = (name: string, value: string) => (process.env[name] = value);

  afterEach(() => OPENCODE_SETTINGS.variables.forEach(({ env }) => delete process.env[env]));

  it('use the defaults without (valid) overrides', () => {
    expect({ ...values }).toEqual({
      dockerImage: 'ghcr.io/forepath/agenstra-manager-worker:latest',
      serverUsername: 'opencode',
      healthTimeoutMs: 60_000,
      microvmHealthTimeoutMs: 600_000,
      configReloadTimeoutMs: 60_000,
      operationWaitMs: 60_000,
    });
    set('OPENCODE_AGENT_OPERATION_WAIT_MS', 'abc');
    expect(values.operationWaitMs).toBe(60_000);
    set('OPENCODE_AGENT_OPERATION_WAIT_MS', '0');
    expect(values.operationWaitMs).toBe(60_000);
  });

  it('take overrides and enforce their minimum', () => {
    set('OPENCODE_CONFIG_RELOAD_TIMEOUT_MS', '120000');
    expect(values.configReloadTimeoutMs).toBe(120_000);
    set('OPENCODE_CONFIG_RELOAD_TIMEOUT_MS', '10');
    expect(values.configReloadTimeoutMs).toBe(5_000);
    set('OPENCODE_AGENT_OPERATION_WAIT_MS', '10');
    expect(values.operationWaitMs).toBe(1_000);
  });
});
