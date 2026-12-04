import {
  OPENCODE_AGENT_OPERATION_WAIT_MS_DEFAULT,
  OPENCODE_CONFIG_RELOAD_TIMEOUT_MS_DEFAULT,
  readOpencodeAgentOperationWaitMs,
  readOpencodeConfigReloadTimeoutMs,
} from './opencode-agent-operations.utils';

describe('OpenCode agent operation limits', () => {
  it('use the defaults without (valid) overrides', () => {
    expect(readOpencodeConfigReloadTimeoutMs({})).toBe(OPENCODE_CONFIG_RELOAD_TIMEOUT_MS_DEFAULT);
    expect(readOpencodeAgentOperationWaitMs({ OPENCODE_AGENT_OPERATION_WAIT_MS: 'abc' })).toBe(
      OPENCODE_AGENT_OPERATION_WAIT_MS_DEFAULT,
    );
    expect(readOpencodeAgentOperationWaitMs({ OPENCODE_AGENT_OPERATION_WAIT_MS: '0' })).toBe(
      OPENCODE_AGENT_OPERATION_WAIT_MS_DEFAULT,
    );
  });

  it('take overrides and enforce their minimum', () => {
    expect(readOpencodeConfigReloadTimeoutMs({ OPENCODE_CONFIG_RELOAD_TIMEOUT_MS: '120000' })).toBe(120_000);
    expect(readOpencodeConfigReloadTimeoutMs({ OPENCODE_CONFIG_RELOAD_TIMEOUT_MS: '10' })).toBe(5_000);
    expect(readOpencodeAgentOperationWaitMs({ OPENCODE_AGENT_OPERATION_WAIT_MS: '10' })).toBe(1_000);
  });
});
