import { CustomerTrustLevel, TRUST_FACTOR_ORDER } from '@decabill/profiles-api';

import {
  applyTrustLevelCaps,
  clampTrustScore,
  inFactorOrder,
  isTrustSnapshotFresh,
  resolveTrustLevel,
  toProfileTrustScore,
  toTrustSnapshot,
} from './trust-score.utils';

describe('trust scores', () => {
  it('have the same levels for every kind', () => {
    expect([120, 119, 70, 69].map(resolveTrustLevel)).toEqual(['green', 'yellow', 'yellow', 'red']);
  });

  it('stay between 0 and 200', () => {
    expect([-40, 90, 260].map(clampTrustScore)).toEqual([0, 90, 200]);
  });

  it('stay below the next level while a factor sets a limit', () => {
    const { GREEN, RED, YELLOW } = CustomerTrustLevel;

    expect(applyTrustLevelCaps(160, [{ capLevel: RED }])).toBe(69);
    expect(applyTrustLevelCaps(40, [{ capLevel: RED }])).toBe(40);
    expect(applyTrustLevelCaps(160, [{ capLevel: YELLOW }, { capLevel: RED }])).toBe(69);
    expect(applyTrustLevelCaps(160, [{ capLevel: YELLOW }])).toBe(119);
    expect(applyTrustLevelCaps(160, [{}, { capLevel: GREEN }])).toBe(160);
  });

  it('are used for an hour', () => {
    const now = Date.now();
    const scoredAt = (trustScoreUpdatedAt: Date): boolean =>
      isTrustSnapshotFresh({ trustScore: 100, trustLevel: CustomerTrustLevel.YELLOW, trustScoreUpdatedAt }, now);

    expect(scoredAt(new Date(now))).toBe(true);
    expect(scoredAt(new Date(now - 2 * 3_600_000))).toBe(false);
    expect(isTrustSnapshotFresh({}, now)).toBe(false);
  });

  it('list their factors in the same order whoever adds them, unknown ones last', () => {
    const factor = (id: string) => ({ id, label: id, description: id, points: 1, source: 'x' });
    const [first, second] = TRUST_FACTOR_ORDER;

    expect(inFactorOrder([factor('other'), factor(second), factor(first)]).map(({ id }) => id)).toEqual([
      first,
      second,
      'other',
    ]);
  });

  it('name whose score it is', () => {
    const summary = {
      score: 1,
      level: 'red',
      baseScore: 100,
      factors: [],
      computedAt: new Date(),
      sources: [],
    } as const;

    expect(toTrustSnapshot({})).toEqual({ score: null, level: null, updatedAt: null });
    expect(toProfileTrustScore({ id: 's1' }, { ...summary, factors: [], sources: [] })).toMatchObject({
      profileId: 's1',
      userId: null,
      score: 1,
    });
  });
});
