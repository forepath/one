import { CustomerTrustLevel, type TrustScoreFactor, type TrustScoreSubject } from '@decabill/profiles-api';
import { Logger } from '@nestjs/common';

import type { TrustScoredProfile } from '../../types/trust-score-columns.types';

import { ProfileTrustScoreBaseService } from './profile-trust-score-base.service';

describe('ProfileTrustScoreBaseService', () => {
  const find = jest.fn();
  const save = jest.fn();
  const events = { publish: jest.fn() };
  const contributions = { listTrustFactors: jest.fn() };
  const own = jest.fn();

  class TestScoreService extends ProfileTrustScoreBaseService<TrustScoredProfile> {
    protected readonly kind = 'customer' as const;
    protected readonly logger = new Logger('test');

    protected getProfile = find;
    protected saveSnapshot = save;
    protected listOwnFactors = own;

    constructor() {
      super(contributions as never, events as never);
    }

    protected eventPayload = (): Record<string, unknown> => ({});
    protected toSubject = ({ id }: TrustScoredProfile): TrustScoreSubject => ({
      kind: 'customer',
      profileId: id,
      userId: 'u1',
    });
  }

  const service = new TestScoreService();
  const factor = (id: string, points: number, more: Partial<TrustScoreFactor> = {}): TrustScoreFactor => ({
    id,
    label: id,
    description: id,
    points,
    source: 'test',
    ...more,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    own.mockReturnValue([]);
    contributions.listTrustFactors.mockResolvedValue([]);
  });

  it('adds the own factors and those of other areas to the base score and stores the result', async () => {
    find.mockResolvedValue({ id: 'p1', trustLevel: CustomerTrustLevel.YELLOW });
    own.mockReturnValue([factor('profile_complete', 10)]);
    contributions.listTrustFactors.mockResolvedValue([factor('failed_payments', -20)]);

    const summary = await service.recomputeForProfileId('p1');

    expect(summary).toMatchObject({ score: 90, level: CustomerTrustLevel.YELLOW, sources: ['test'] });
    expect(summary.factors[0]).toMatchObject({ id: 'base_score', points: 100 });
    expect(save).toHaveBeenCalledWith('p1', {
      trustScore: 90,
      trustLevel: CustomerTrustLevel.YELLOW,
      trustScoreUpdatedAt: expect.any(Date),
    });
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('uses a fresh score without storing it again', async () => {
    const trustScoreUpdatedAt = new Date();
    const profile = { id: 'p1', trustScore: 110, trustLevel: CustomerTrustLevel.YELLOW, trustScoreUpdatedAt };

    find.mockResolvedValue(profile);

    await expect(service.getSummaryForProfileId('p1')).resolves.toMatchObject({
      score: 110,
      computedAt: trustScoreUpdatedAt,
    });
    await expect(service.ensureFreshSnapshot(profile)).resolves.toBe(profile);
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps a locked account red whatever its bonuses', async () => {
    find.mockResolvedValue({ id: 'p1', trustLevel: CustomerTrustLevel.GREEN });
    contributions.listTrustFactors.mockResolvedValue([
      factor('bonus', 90),
      factor('account_locked', -50, { capLevel: CustomerTrustLevel.RED }),
    ]);

    await expect(service.recomputeForProfileId('p1')).resolves.toMatchObject({
      score: 69,
      level: CustomerTrustLevel.RED,
    });
    expect(events.publish).toHaveBeenCalledTimes(1);
  });

  // Profiles found via search can belong to a deleted user; re-resolving them through the user failed.
  it('refreshes an old score without loading the profile again, and keeps the old one after an error', async () => {
    const old = { id: 'p1', trustScore: 50, trustLevel: CustomerTrustLevel.RED, trustScoreUpdatedAt: new Date(0) };

    await expect(service.ensureFreshSnapshot(old)).resolves.toMatchObject({ id: 'p1', trustScore: 100 });
    expect(find).not.toHaveBeenCalled();

    const error = jest.spyOn(service['logger'], 'error').mockImplementation();

    save.mockRejectedValue(new Error('down'));

    await expect(service.ensureFreshSnapshot(old)).resolves.toBe(old);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('p1'), expect.any(Error));
  });

  it('only logs errors of the background', async () => {
    const error = jest.spyOn(service['logger'], 'error').mockImplementation();

    find.mockRejectedValue(new Error('down'));
    service.triggerRecomputeForProfileId('p1');
    await new Promise((resolve) => setImmediate(resolve));

    expect(error).toHaveBeenCalledWith(expect.stringContaining('p1'), expect.any(Error));
  });
});
