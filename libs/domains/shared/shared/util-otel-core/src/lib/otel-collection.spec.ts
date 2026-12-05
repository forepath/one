import { processServesHttpApi, shouldCollectOtelDbMetrics } from './otel-collection';

const enabledEnv = { OTEL_ENABLED: 'true', OTEL_USERNAME: 'otel', OTEL_PASSWORD: 'secret' };

describe('otel-collection', () => {
  it('derives HTTP serving from QUEUE_ROLE like shouldRunApiHttp', () => {
    expect(processServesHttpApi({})).toBe(true);
    expect(processServesHttpApi({ QUEUE_ROLE: ' ' })).toBe(true);
    expect(processServesHttpApi({ QUEUE_ROLE: 'api' })).toBe(true);
    expect(processServesHttpApi({ QUEUE_ROLE: 'ALL' })).toBe(true);
    expect(processServesHttpApi({ QUEUE_ROLE: 'worker' })).toBe(false);
    expect(processServesHttpApi({ QUEUE_ROLE: 'scheduler' })).toBe(false);
  });

  it('collects only when OTEL is enabled and the process serves HTTP', () => {
    expect(shouldCollectOtelDbMetrics({ env: enabledEnv })).toBe(true);
    expect(shouldCollectOtelDbMetrics({ env: { ...enabledEnv, QUEUE_ROLE: 'worker' } })).toBe(false);
    expect(shouldCollectOtelDbMetrics({ env: { ...enabledEnv, OTEL_ENABLED: 'false' } })).toBe(false);
    expect(shouldCollectOtelDbMetrics({ env: { ...enabledEnv, OTEL_PASSWORD: '' } })).toBe(false);
  });

  it('accepts an explicit servesHttpApi override', () => {
    expect(shouldCollectOtelDbMetrics({ env: enabledEnv, servesHttpApi: false })).toBe(false);
    expect(shouldCollectOtelDbMetrics({ env: { ...enabledEnv, QUEUE_ROLE: 'worker' }, servesHttpApi: true })).toBe(
      true,
    );
    expect(shouldCollectOtelDbMetrics({ env: {}, servesHttpApi: true })).toBe(false);
  });
});
