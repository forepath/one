import type { AlertMetricCondition } from '@forepath/decabill/backend/util-contributor-host';

import { aggregatePoints, compareAlertValue, nextAlertState } from './alert-state.utils';

const NOW = new Date('2026-12-31T12:00:00Z');
const at = (minutes: number): Date => new Date(NOW.getTime() + minutes * 60_000);
const condition: AlertMetricCondition = {
  type: 'metric',
  dataset: { kind: 'signal', signal: 'cpu_percent' },
  aggregation: 'avg',
  windowMinutes: 15,
  comparator: 'gt',
  threshold: 90,
  recoveryThreshold: 80,
  forMinutes: 10,
  noData: 'ignore',
};
const OK = { state: 'ok', pendingSince: null } as const;
const FIRING = { state: 'firing', pendingSince: null } as const;

describe('alert state', () => {
  it('waits for the duration, fires once and ends at the recovery value', () => {
    const pending = nextAlertState({ state: 'ok', pendingSince: null }, condition, 95, at(0));

    expect(pending).toEqual({ state: 'pending', pendingSince: at(0), transition: null });
    expect(nextAlertState(pending, condition, 95, at(9))).toMatchObject({ state: 'pending', pendingSince: at(0) });
    expect(nextAlertState(pending, condition, 85, at(9))).toMatchObject({ state: 'ok', transition: null });

    const firing = nextAlertState(pending, condition, 95, at(10));

    expect(firing).toMatchObject({ state: 'firing', transition: 'fire' });
    expect(nextAlertState(firing, condition, 85, at(11))).toMatchObject({ state: 'firing', transition: null });
    expect(nextAlertState(firing, condition, 80, at(12))).toMatchObject({ state: 'ok', transition: 'resolve' });
  });

  it('fires at once without a duration', () => {
    expect(
      nextAlertState({ state: 'ok', pendingSince: null }, { ...condition, forMinutes: 0 }, 91, NOW).transition,
    ).toBe('fire');
  });

  it('keeps the state without data unless the rule asks for an alert', () => {
    const ok = { state: 'ok', pendingSince: null } as const;

    expect(nextAlertState(ok, condition, null, NOW)).toMatchObject({ state: 'ok', transition: null });
    expect(nextAlertState({ ...ok, state: 'firing' }, condition, null, NOW).state).toBe('firing');
    expect(nextAlertState(ok, { ...condition, noData: 'alert', forMinutes: 0 }, null, NOW).transition).toBe('fire');
  });

  it('compares and aggregates', () => {
    expect((['gt', 'gte', 'lt', 'lte'] as const).map((entry) => compareAlertValue(1, entry, 1))).toEqual([
      false,
      true,
      false,
      true,
    ]);

    const points: Array<[number, number]> = [
      [1, 1],
      [2, 5],
      [3, 3],
    ];

    expect((['avg', 'max', 'min', 'last'] as const).map((entry) => aggregatePoints(points, entry))).toEqual([
      3, 5, 1, 3,
    ]);
    expect(aggregatePoints([], 'avg')).toBeNull();
  });
});

describe('hysteresis', () => {
  it.each([
    // Upper limit: 80 to 90 is between the two values
    ['gt', 90, 80, 90, 'ok'],
    ['gt', 90, 80, 90.1, 'firing'],
    ['gte', 90, 80, 90, 'firing'],
    ['lt', 10, 20, 10, 'ok'],
    ['lt', 10, 20, 9.9, 'firing'],
    ['lte', 10, 20, 10, 'firing'],
  ] as const)('%s %d (recovery %d): %d starts as %s', (comparator, threshold, recoveryThreshold, value, state) => {
    const rule = { ...condition, comparator, threshold, recoveryThreshold, forMinutes: 0 };

    expect(nextAlertState(OK, rule, value, NOW).state).toBe(state);
  });

  it.each([
    ['gt', 90, 80, 80.1, null],
    ['gt', 90, 80, 80, 'resolve'],
    ['gte', 90, 80, 80, null],
    ['gte', 90, 80, 79.9, 'resolve'],
    ['lt', 10, 20, 19.9, null],
    ['lt', 10, 20, 20, 'resolve'],
    ['lte', 10, 20, 20, null],
    ['lte', 10, 20, 20.1, 'resolve'],
  ] as const)('%s %d (recovery %d): %d ends with %s', (comparator, threshold, recoveryThreshold, value, transition) => {
    const rule = { ...condition, comparator, threshold, recoveryThreshold };

    expect(nextAlertState(FIRING, rule, value, NOW).transition).toBe(transition);
  });

  it('recovers at the threshold itself without a recovery value', () => {
    const rule = { ...condition, recoveryThreshold: undefined };

    expect(nextAlertState(FIRING, rule, 90.1, NOW).transition).toBeNull();
    expect(nextAlertState(FIRING, rule, 90, NOW).transition).toBe('resolve');
  });

  it('uses the recovery value only while an alert is running', () => {
    expect(nextAlertState({ state: 'pending', pendingSince: at(-5) }, condition, 85, NOW)).toEqual({
      ...OK,
      transition: null,
    });
  });
});

describe('duration', () => {
  it('starts again after a value in between was normal', () => {
    const first = nextAlertState(OK, condition, 95, at(0));
    const normal = nextAlertState(first, condition, 50, at(8));
    const second = nextAlertState(normal, condition, 95, at(9));

    expect(second).toMatchObject({ state: 'pending', pendingSince: at(9) });
    expect(nextAlertState(second, condition, 95, at(18)).transition).toBeNull();
    expect(nextAlertState(second, condition, 95, at(19)).transition).toBe('fire');
  });

  it('goes on while values are missing', () => {
    const pending = nextAlertState(OK, condition, 95, at(0));
    const gap = nextAlertState(pending, condition, null, at(5));

    expect(gap).toEqual({ state: 'pending', pendingSince: at(0), transition: null });
    expect(nextAlertState(gap, condition, 95, at(10)).transition).toBe('fire');
  });

  it('applies to missing values too when they are an alert', () => {
    const rule = { ...condition, noData: 'alert' } as const;
    const pending = nextAlertState(OK, rule, null, at(0));

    expect(pending).toEqual({ state: 'pending', pendingSince: at(0), transition: null });
    expect(nextAlertState(pending, rule, null, at(10)).transition).toBe('fire');
    expect(nextAlertState(FIRING, rule, null, at(11))).toEqual({ ...FIRING, transition: null });
    expect(nextAlertState(FIRING, rule, 50, at(12)).transition).toBe('resolve');
  });

  it('begins now when the start of a waiting rule is unknown', () => {
    expect(nextAlertState({ state: 'pending', pendingSince: null }, condition, 95, NOW)).toEqual({
      state: 'pending',
      pendingSince: NOW,
      transition: null,
    });
  });
});
