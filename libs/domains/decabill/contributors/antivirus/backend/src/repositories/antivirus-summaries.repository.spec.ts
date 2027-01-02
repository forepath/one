import type { Repository } from 'typeorm';

import type { AntivirusSummaryEntity } from '../entities/antivirus-summary.entity';
import type { AntivirusSummaryInput } from '../types/antivirus-summaries.types';

import { AntivirusSummariesRepository } from './antivirus-summaries.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

const NOW = new Date('2027-01-02T10:00:00Z');

function input(overrides: Partial<AntivirusSummaryInput> = {}): AntivirusSummaryInput {
  return {
    itemId: 'item',
    subscriptionId: 'sub',
    installed: true,
    engineVersion: '1.4.3',
    signatureVersion: '27500',
    signaturesUpdatedAt: NOW,
    daemonActive: true,
    quarantineCount: 2,
    lastCollectedAt: NOW,
    ...overrides,
  } as AntivirusSummaryInput;
}

describe('AntivirusSummariesRepository', () => {
  const table = { findOne: jest.fn(), create: jest.fn((value) => value), save: jest.fn(), update: jest.fn() };
  const repository = new AntivirusSummariesRepository(table as unknown as Repository<AntivirusSummaryEntity>);

  beforeEach(() => {
    jest.clearAllMocks();
    table.findOne.mockResolvedValue(null);
  });

  it('only reads and changes rows of the current tenant', async () => {
    await repository.findByItemId('item');
    await repository.recordScanResult('item', NOW, 3);

    expect(table.findOne).toHaveBeenCalledWith({ where: { itemId: 'item', tenantId: 'tenant-a' } });
    expect(table.update).toHaveBeenCalledWith(
      { itemId: 'item', tenantId: 'tenant-a' },
      { lastScanAt: NOW, lastInfectedCount: 3 },
    );
  });

  it('creates the row of a service with the first state', async () => {
    await repository.upsert(input({ daemonExpected: true, lastScan: { at: NOW, infectedFiles: 1 } }));

    expect(table.save).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item',
        tenantId: 'tenant-a',
        daemonExpected: true,
        lastScanAt: NOW,
        lastInfectedCount: 1,
      }),
    );
  });

  it('keeps the last scan and the expected scanner when a later state does not name them', async () => {
    table.findOne.mockResolvedValue({ itemId: 'item', daemonExpected: true, lastScanAt: NOW, lastInfectedCount: 4 });

    await repository.upsert(input({ daemonActive: false }));

    expect(table.create).not.toHaveBeenCalled();
    expect(table.save).toHaveBeenCalledWith(
      expect.objectContaining({ daemonActive: false, daemonExpected: true, lastScanAt: NOW, lastInfectedCount: 4 }),
    );
  });
});
