import { runWithTenantId } from '@forepath/shared/backend';
import { QueryFailedError } from 'typeorm';

import { OpenPositionsRepository } from './open-positions.repository';

describe('OpenPositionsRepository', () => {
  const mockGetMany = jest.fn();
  const mockGetCount = jest.fn();
  const mockGetOne = jest.fn();
  const mockGetRawOne = jest.fn();
  const mockSetLock = jest.fn().mockReturnThis();
  const mockOrderBy = jest.fn().mockReturnThis();
  const mockTake = jest.fn().mockReturnThis();
  const mockAndWhere = jest.fn().mockReturnThis();
  const mockWhere = jest.fn().mockReturnThis();
  const mockInnerJoin = jest.fn().mockReturnThis();
  const mockSelect = jest.fn().mockReturnThis();
  const mockUpdateExecute = jest.fn();
  const mockUpdateWhereInIds = jest.fn().mockReturnThis();
  const mockUpdateAndWhere = jest.fn().mockReturnThis();
  const mockUpdateSet = jest.fn().mockReturnThis();
  const mockUpdate = jest.fn(() => ({
    set: mockUpdateSet,
    whereInIds: mockUpdateWhereInIds,
    andWhere: mockUpdateAndWhere,
    execute: mockUpdateExecute,
  }));
  const createQueryBuilderReturn = {
    innerJoin: mockInnerJoin,
    where: mockWhere,
    andWhere: mockAndWhere,
    orderBy: mockOrderBy,
    take: mockTake,
    setLock: mockSetLock,
    select: mockSelect,
    getMany: mockGetMany,
    getCount: mockGetCount,
    getOne: mockGetOne,
    getRawOne: mockGetRawOne,
    update: mockUpdate,
  };
  const mockCreateQueryBuilder = jest.fn(() => createQueryBuilderReturn);
  const mockRepository = {
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: mockCreateQueryBuilder,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    mockCreateQueryBuilder.mockImplementation(() => createQueryBuilderReturn);
    mockInnerJoin.mockReturnThis();
    mockWhere.mockReturnThis();
    mockAndWhere.mockReturnThis();
    mockOrderBy.mockReturnThis();
    mockTake.mockReturnThis();
    mockSetLock.mockReturnThis();
    mockSelect.mockReturnThis();
    mockUpdateSet.mockReturnThis();
    mockUpdateWhereInIds.mockReturnThis();
    mockUpdateAndWhere.mockReturnThis();
  });

  describe('create', () => {
    it('creates and saves an open position', async () => {
      const dto = {
        subscriptionId: 'sub-1',
        userId: 'user-1',
        description: 'Subscription 123',
        billUntil: new Date('2024-02-01'),
        skipIfNoBillableAmount: true,
      };
      const created = { id: 'pos-1', ...dto, createdAt: new Date() };

      mockRepository.create.mockReturnValue(created);
      mockRepository.save.mockResolvedValue(created);

      const repository = new OpenPositionsRepository(mockRepository as never);
      const result = await repository.create(dto);

      expect(mockRepository.create).toHaveBeenCalledWith(dto);
      expect(mockRepository.save).toHaveBeenCalledWith(created);
      expect(result).toEqual(created);
    });
  });

  describe('createUniqueBySourceRef', () => {
    it('returns created true when save succeeds', async () => {
      const dto = {
        subscriptionId: 'sub-1',
        userId: 'user-1',
        sourceRef: 'config_change:change-1',
        billUntil: new Date('2024-02-01'),
        skipIfNoBillableAmount: true,
      };
      const saved = { id: 'pos-1', ...dto, createdAt: new Date() };

      mockRepository.create.mockReturnValue(saved);
      mockRepository.save.mockResolvedValue(saved);

      const repository = new OpenPositionsRepository(mockRepository as never);
      const result = await repository.createUniqueBySourceRef(dto);

      expect(result).toEqual({ entity: saved, created: true });
    });

    it('reloads by sourceRef when save hits a unique violation', async () => {
      const dto = {
        subscriptionId: 'sub-1',
        userId: 'user-1',
        sourceRef: 'config_change:change-1',
        billUntil: new Date('2024-02-01'),
        skipIfNoBillableAmount: true,
      };
      const existing = { id: 'pos-existing', ...dto, createdAt: new Date() };

      mockRepository.create.mockReturnValue(dto);
      mockRepository.save.mockRejectedValue(new QueryFailedError('INSERT', [], { code: '23505' } as never));
      mockGetOne.mockResolvedValue(existing);

      const repository = new OpenPositionsRepository(mockRepository as never);
      const result = await runWithTenantId('default', () => repository.createUniqueBySourceRef(dto));

      expect(result).toEqual({ entity: existing, created: false });
      expect(mockWhere).toHaveBeenCalledWith('pos.source_ref = :sourceRef', {
        sourceRef: 'config_change:change-1',
      });
    });
  });

  describe('findUnbilledByUserId', () => {
    it('finds positions with null invoiceRefId for user in tenant', async () => {
      const positions = [
        {
          id: 'pos-1',
          userId: 'user-1',
          subscriptionId: 'sub-1',
          invoiceRefId: null,
          createdAt: new Date(),
        },
      ];

      mockGetMany.mockResolvedValue(positions);

      const repository = new OpenPositionsRepository(mockRepository as never);
      const result = await runWithTenantId('default', () => repository.findUnbilledByUserId('user-1'));

      expect(mockCreateQueryBuilder).toHaveBeenCalledWith('pos');
      expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
      expect(result).toEqual(positions);
    });
  });

  describe('period charges', () => {
    const run = <T>(work: (repository: OpenPositionsRepository) => Promise<T>) =>
      runWithTenantId('default', () => work(new OpenPositionsRepository(mockRepository as never)));

    it('findUnbilledPeriodCharges leaves corrections out', async () => {
      mockGetMany.mockResolvedValue([
        { id: 'charge', adjustmentNet: null },
        { id: 'correction', adjustmentNet: '-1.00' },
      ]);

      expect((await run((repository) => repository.findUnbilledPeriodCharges('sub-1'))).map(({ id }) => id)).toEqual([
        'charge',
      ]);
    });

    it('findChargedUntil is the end of the latest charge', async () => {
      const billUntil = new Date('2026-02-01');

      mockGetOne.mockResolvedValueOnce({ billUntil }).mockResolvedValueOnce(null);

      expect(await run((repository) => repository.findChargedUntil('sub-1'))).toBe(billUntil);
      expect(mockOrderBy).toHaveBeenCalledWith('pos.billUntil', 'DESC');
      expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
      expect(await run((repository) => repository.findChargedUntil('sub-1'))).toBeNull();
    });

    it('hasBilledPeriodCharge counts invoiced charges only', async () => {
      mockGetCount.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

      expect(await run((repository) => repository.hasBilledPeriodCharge('sub-1'))).toBe(true);
      expect(mockAndWhere).toHaveBeenCalledWith('pos.invoice_ref_id IS NOT NULL');
      expect(mockAndWhere).toHaveBeenCalledWith('pos.adjustment_net IS NULL');
      expect(await run((repository) => repository.hasBilledPeriodCharge('sub-1'))).toBe(false);
    });
  });

  it('sumUnbilledCorrections adds up waiting corrections of the tenant', async () => {
    mockGetRawOne.mockResolvedValueOnce({ net: '12.5000' }).mockResolvedValueOnce(undefined);

    await runWithTenantId('default', async () => {
      const repository = new OpenPositionsRepository(mockRepository as never);

      expect(await repository.sumUnbilledCorrections('sub-1')).toBe(12.5);
      expect(await repository.sumUnbilledCorrections('sub-1')).toBe(0);
    });
    expect(mockAndWhere).toHaveBeenCalledWith('pos.invoice_ref_id IS NULL');
    expect(mockAndWhere).toHaveBeenCalledWith('pos.adjustment_net IS NOT NULL');
    expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
  });

  describe('changes of unbilled charges', () => {
    const update = {
      set: jest.fn(),
      where: jest.fn(),
      andWhere: jest.fn(),
      execute: jest.fn(),
    };
    const run = <T>(work: (repository: OpenPositionsRepository) => Promise<T>) =>
      runWithTenantId('default', () => work(new OpenPositionsRepository(mockRepository as never)));
    const until = new Date('2026-03-01');

    beforeEach(() => {
      update.set.mockReturnValue(update);
      update.where.mockReturnValue(update);
      update.andWhere.mockReturnValue(update);
      mockUpdate.mockReturnValue(update as never);
    });

    it('extendUnbilled only extends the charge it has read, and never an invoiced one', async () => {
      const from = new Date('2026-02-01');

      update.execute.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

      expect(await run((repository) => repository.extendUnbilled('pos-1', from, until))).toBe(true);
      expect(update.set).toHaveBeenCalledWith({ billUntil: until });
      expect(update.where).toHaveBeenCalledWith('id = :id AND bill_until = :from AND invoice_ref_id IS NULL', {
        id: 'pos-1',
        from,
      });
      expect(update.andWhere).toHaveBeenCalledWith(expect.stringContaining('tenant_id = :tenantId'), {
        tenantId: 'default',
      });
      expect(await run((repository) => repository.extendUnbilled('pos-1', from, until))).toBe(false);
    });

    it('limitUnbilledPeriodCharges shortens open period charges only', async () => {
      update.execute.mockResolvedValue({ affected: 2 });

      expect(await run((repository) => repository.limitUnbilledPeriodCharges('sub-1', until))).toBe(2);
      expect(update.andWhere).toHaveBeenCalledWith('invoice_ref_id IS NULL');
      expect(update.andWhere).toHaveBeenCalledWith('adjustment_net IS NULL');
      expect(update.andWhere).toHaveBeenCalledWith('bill_until > :billUntil', { billUntil: until });
    });

    it('markPeriodChargeBilled does not take over a charge of another invoice', async () => {
      mockGetOne.mockResolvedValue({ id: 'pos-1' });

      await run((repository) => repository.markPeriodChargeBilled('pos-1', 'ref-1', until));

      expect(update.set).toHaveBeenCalledWith({ invoiceRefId: 'ref-1', billUntil: until });
      expect(update.where).toHaveBeenCalledWith('id = :id AND invoice_ref_id IS NULL', { id: 'pos-1' });
    });
  });

  describe('markBilled', () => {
    it('updates position with invoiceRefId when in tenant', async () => {
      const entity = {
        id: 'pos-1',
        userId: 'user-1',
        invoiceRefId: undefined as string | undefined,
      };

      mockGetOne.mockResolvedValue(entity);
      mockRepository.save.mockImplementation((e) => Promise.resolve({ ...e }));

      const repository = new OpenPositionsRepository(mockRepository as never);
      const result = await runWithTenantId('default', () => repository.markBilled('pos-1', 'ref-1'));

      expect(mockAndWhere).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'default' });
      expect(entity.invoiceRefId).toBe('ref-1');
      expect(mockRepository.save).toHaveBeenCalledWith(entity);
      expect(result.invoiceRefId).toBe('ref-1');
    });

    it('throws when position not found in tenant', async () => {
      mockGetOne.mockResolvedValue(null);

      const repository = new OpenPositionsRepository(mockRepository as never);

      await expect(runWithTenantId('default', () => repository.markBilled('pos-missing', 'ref-1'))).rejects.toThrow(
        'Open position pos-missing not found',
      );
      expect(mockRepository.save).not.toHaveBeenCalled();
    });
  });
});
