import { EmployeeTrustScoreService } from './employee-trust-score.service';
import {
  applyTrustLevelCaps,
  clampTrustScore,
  isTrustSnapshotFresh,
  resolveTrustLevel,
} from './profile-trust-score.base';
import { SupplierTrustScoreService } from './supplier-trust-score.service';
import { TrustScoreProviderRegistry } from './trust-score-provider.registry';
import { CustomerTrustLevel } from './trust-score.types';

describe('profile trust score engine', () => {
  it('maps the same thresholds for every kind', () => {
    expect(resolveTrustLevel(120)).toBe(CustomerTrustLevel.GREEN);
    expect(resolveTrustLevel(119)).toBe(CustomerTrustLevel.YELLOW);
    expect(resolveTrustLevel(70)).toBe(CustomerTrustLevel.YELLOW);
    expect(resolveTrustLevel(69)).toBe(CustomerTrustLevel.RED);
  });

  it('clamps to 0-200', () => {
    expect(clampTrustScore(-40)).toBe(0);
    expect(clampTrustScore(260)).toBe(200);
  });

  it('holds the score below yellow while a red cap applies', () => {
    expect(applyTrustLevelCaps(160, [{ capLevel: CustomerTrustLevel.RED }])).toBe(69);
    expect(applyTrustLevelCaps(40, [{ capLevel: CustomerTrustLevel.RED }])).toBe(40);
    expect(applyTrustLevelCaps(160, [{ capLevel: CustomerTrustLevel.YELLOW }])).toBe(119);
    expect(applyTrustLevelCaps(160, [{}, { capLevel: CustomerTrustLevel.GREEN }])).toBe(160);
  });

  it('treats snapshots older than the TTL as stale', () => {
    const now = Date.now();

    expect(
      isTrustSnapshotFresh(
        { trustScore: 100, trustLevel: CustomerTrustLevel.YELLOW, trustScoreUpdatedAt: new Date(now) },
        now,
      ),
    ).toBe(true);
    expect(
      isTrustSnapshotFresh(
        { trustScore: 100, trustLevel: CustomerTrustLevel.YELLOW, trustScoreUpdatedAt: new Date(now - 2 * 3600_000) },
        now,
      ),
    ).toBe(false);
    expect(isTrustSnapshotFresh({ trustScore: null, trustLevel: null, trustScoreUpdatedAt: null }, now)).toBe(false);
  });
});

describe('TrustScoreProviderRegistry kinds', () => {
  it('defaults providers without kinds to customers', () => {
    const registry = new TrustScoreProviderRegistry();

    registry.register({ id: 'legacy', evaluate: jest.fn() });
    registry.register({ id: 'supplier-only', kinds: ['supplier'], evaluate: jest.fn() });
    registry.register({ id: 'accounts', kinds: ['customer', 'employee'], evaluate: jest.fn() });

    expect(registry.getProviders().map((p) => p.id)).toEqual(['legacy', 'accounts']);
    expect(registry.getProviders('supplier').map((p) => p.id)).toEqual(['supplier-only']);
    expect(registry.getProviders('employee').map((p) => p.id)).toEqual(['accounts']);
  });
});

describe('SupplierTrustScoreService', () => {
  const repository = { findByIdOrThrow: jest.fn(), saveTrustScoreSnapshot: jest.fn() };
  const publisher = { publish: jest.fn() };
  let registry: TrustScoreProviderRegistry;
  let service: SupplierTrustScoreService;

  beforeEach(() => {
    jest.resetAllMocks();
    registry = new TrustScoreProviderRegistry();
    service = new SupplierTrustScoreService(repository as never, registry, publisher as never);
  });

  it('evaluates supplier providers by profile id and publishes the supplier level change', async () => {
    const evaluate = jest
      .fn()
      .mockResolvedValue([
        { id: 'supplier_tenure', label: 'x', description: 'x', points: 25, source: 'internal_supplier' },
      ]);

    registry.register({ id: 'internal_supplier', kinds: ['supplier'], evaluate });
    registry.register({ id: 'customer-only', evaluate: jest.fn().mockResolvedValue([{ points: -100 }]) });
    repository.findByIdOrThrow.mockResolvedValue({
      id: 'sup-1',
      supplierNumber: 'S-1',
      trustLevel: CustomerTrustLevel.YELLOW,
    });

    const result = await service.recomputeForProfileId('sup-1');

    expect(evaluate).toHaveBeenCalledWith('sup-1', { kind: 'supplier', profileId: 'sup-1', userId: null });
    expect(result.score).toBe(125);
    expect(result.level).toBe(CustomerTrustLevel.GREEN);
    expect(repository.saveTrustScoreSnapshot).toHaveBeenCalledWith(
      'sup-1',
      expect.objectContaining({ trustScore: 125, trustLevel: CustomerTrustLevel.GREEN }),
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'supplier_trust.level_changed',
      expect.objectContaining({ profileId: 'sup-1', supplierNumber: 'S-1', previousLevel: 'yellow', level: 'green' }),
      undefined,
    );
  });
});

describe('EmployeeTrustScoreService', () => {
  const repository = { findByIdOrThrow: jest.fn(), findByUserId: jest.fn(), saveTrustScoreSnapshot: jest.fn() };
  const publisher = { publish: jest.fn() };
  let registry: TrustScoreProviderRegistry;
  let service: EmployeeTrustScoreService;

  beforeEach(() => {
    jest.resetAllMocks();
    registry = new TrustScoreProviderRegistry();
    service = new EmployeeTrustScoreService(repository as never, registry, publisher as never);
  });

  it('keeps a locked account red whatever its bonuses', async () => {
    registry.register({
      id: 'p',
      kinds: ['employee'],
      evaluate: jest.fn().mockResolvedValue([
        { id: 'bonus', label: 'x', description: 'x', points: 90, source: 'p' },
        {
          id: 'account_locked',
          label: 'x',
          description: 'x',
          points: -50,
          source: 'p',
          capLevel: CustomerTrustLevel.RED,
        },
      ]),
    });
    repository.findByIdOrThrow.mockResolvedValue({
      id: 'emp-1',
      userId: 'user-1',
      trustLevel: CustomerTrustLevel.GREEN,
    });

    const result = await service.recomputeForProfileId('emp-1');

    expect(result.score).toBe(69);
    expect(result.level).toBe(CustomerTrustLevel.RED);
    expect(publisher.publish).toHaveBeenCalledWith(
      'employee_trust.level_changed',
      expect.objectContaining({ userId: 'user-1', profileId: 'emp-1', level: 'red' }),
      'user-1',
    );
  });

  it('ignores accounts without an employee profile', async () => {
    repository.findByUserId.mockResolvedValue(null);

    service.triggerRecomputeForUser('user-x');
    service.triggerRecomputeForUser(null);
    await new Promise((resolve) => setImmediate(resolve));

    expect(repository.findByUserId).toHaveBeenCalledTimes(1);
    expect(repository.saveTrustScoreSnapshot).not.toHaveBeenCalled();
  });
});
