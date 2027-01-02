import { ALERT_DEFAULT_RULES } from '../constants/alert-default-rules.constants';

describe('predefined rules', () => {
  it('keeps the rules every service starts with', () => {
    expect(
      ALERT_DEFAULT_RULES.map(({ key, severity, enabledByDefault, condition: rule }) => [
        key,
        severity,
        enabledByDefault,
        rule,
      ]),
    ).toEqual(
      (
        [
          ['cpu-high', 'warning', 'cpu_percent', 90, 80, 'avg', 10],
          ['memory-high', 'warning', 'memory_percent', 90, 85, 'avg', 10],
          ['disk-high', 'warning', 'disk_percent', 85, 80, 'last', 0],
          ['disk-critical', 'danger', 'disk_percent', 95, 92, 'last', 0],
        ] as const
      ).map(([key, severity, signal, threshold, recoveryThreshold, aggregation, forMinutes]) => [
        key,
        severity,
        undefined,
        {
          type: 'metric',
          dataset: { kind: 'signal', signal },
          aggregation,
          windowMinutes: 15,
          comparator: 'gt',
          threshold,
          recoveryThreshold,
          forMinutes,
          noData: 'ignore',
        },
      ]),
    );
  });
});
