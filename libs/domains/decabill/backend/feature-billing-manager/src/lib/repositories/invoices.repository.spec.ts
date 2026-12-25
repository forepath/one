import { NotFoundException } from '@nestjs/common';

import { DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';

import { InvoicesRepository } from './invoices.repository';

const createMockQueryBuilder = () => ({
  innerJoin: jest.fn().mockReturnThis(),
  leftJoinAndSelect: jest.fn().mockReturnThis(),
  leftJoin: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  andWhere: jest.fn().mockReturnThis(),
  orderBy: jest.fn().mockReturnThis(),
  addOrderBy: jest.fn().mockReturnThis(),
  select: jest.fn().mockReturnThis(),
  addSelect: jest.fn().mockReturnThis(),
  groupBy: jest.fn().mockReturnThis(),
  addGroupBy: jest.fn().mockReturnThis(),
  take: jest.fn().mockReturnThis(),
  limit: jest.fn().mockReturnThis(),
  skip: jest.fn().mockReturnThis(),
  getCount: jest.fn(),
  getMany: jest.fn(),
  getOne: jest.fn(),
  getRawMany: jest.fn(),
  getRawOne: jest.fn(),
  setParameter: jest.fn().mockReturnThis(),
  clone: jest.fn(),
});

describe('InvoicesRepository', () => {
  let mockQueryBuilder: ReturnType<typeof createMockQueryBuilder>;
  let mockRepository: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let repository: InvoicesRepository;

  beforeEach(() => {
    jest.resetAllMocks();
    mockQueryBuilder = createMockQueryBuilder();
    mockRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn(async (entity) => entity),
      delete: jest.fn(),
      count: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    };
    repository = new InvoicesRepository(mockRepository as never);
  });

  it('claims a delivery only while the document is unsent, and releases only its own claim', async () => {
    const update = jest.fn().mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });
    const claimRepository = new InvoicesRepository({ update } as never);
    const at = new Date('2026-11-21T10:00:00Z');

    await expect(claimRepository.claimDelivery('inv-1', 'sentAt', at)).resolves.toBe(true);
    await expect(
      claimRepository.claimDelivery('inv-1', 'voidDocumentSentAt', at, DocumentDeliveryChannel.LETTER),
    ).resolves.toBe(false);
    expect(update).toHaveBeenNthCalledWith(
      1,
      { id: 'inv-1', sentAt: expect.objectContaining({ _type: 'isNull' }) },
      { sentAt: at, sentVia: 'email' },
    );
    expect(update).toHaveBeenNthCalledWith(
      2,
      { id: 'inv-1', voidDocumentSentAt: expect.objectContaining({ _type: 'isNull' }) },
      { voidDocumentSentAt: at, voidDocumentSentVia: 'letter' },
    );

    update.mockResolvedValueOnce({ affected: 1 });
    await expect(claimRepository.releaseDelivery('inv-1', 'sentAt', at)).resolves.toBe(true);
    expect(update).toHaveBeenLastCalledWith({ id: 'inv-1', sentAt: at }, { sentAt: null, sentVia: null });
  });

  it('findByIdForUser returns invoice when user owns it', async () => {
    const invoice = { id: 'inv-1', userId: 'user-1', status: InvoiceStatus.ISSUED };

    mockQueryBuilder.getOne.mockResolvedValue(invoice);

    await expect(repository.findByIdForUser('inv-1', 'user-1')).resolves.toEqual(invoice);
  });

  it('findByIdForUser returns null when user mismatch', async () => {
    mockQueryBuilder.getOne.mockResolvedValue({ id: 'inv-1', userId: 'other-user', status: InvoiceStatus.ISSUED });

    await expect(repository.findByIdForUser('inv-1', 'user-1')).resolves.toBeNull();
  });

  it('findByIdForUser returns null for draft invoices', async () => {
    mockQueryBuilder.getOne.mockResolvedValue({ id: 'inv-1', userId: 'user-1', status: InvoiceStatus.DRAFT });

    await expect(repository.findByIdForUser('inv-1', 'user-1')).resolves.toBeNull();
  });

  it('findByIdOrThrow throws when invoice missing', async () => {
    mockQueryBuilder.getOne.mockResolvedValue(null);

    await expect(repository.findByIdOrThrow('missing')).rejects.toThrow(NotFoundException);
  });

  it('findByIdOrThrow returns invoice', async () => {
    const invoice = { id: 'inv-1', userId: 'user-1' };

    mockQueryBuilder.getOne.mockResolvedValue(invoice);

    await expect(repository.findByIdOrThrow('inv-1')).resolves.toEqual(invoice);
  });

  it('findAllForAdmin applies filters and pagination', async () => {
    const items = [{ id: 'inv-1' }];

    mockQueryBuilder.getCount.mockResolvedValue(1);
    mockQueryBuilder.getMany.mockResolvedValue(items);

    const result = await repository.findAllForAdmin({
      limit: 10,
      offset: 0,
      search: 'INV',
      userId: 'user-1',
    });

    expect(result).toEqual({ items, total: 1 });
    expect(mockQueryBuilder.andWhere).toHaveBeenCalled();
  });

  it('countByUserId returns count', async () => {
    mockQueryBuilder.getCount.mockResolvedValue(3);

    await expect(repository.countByUserId('user-1')).resolves.toBe(3);
    expect(mockQueryBuilder.getCount).toHaveBeenCalled();
  });

  it('findOpenOverdueByUserId filters open and overdue statuses', async () => {
    const items = [{ id: 'inv-1' }];

    mockQueryBuilder.getMany.mockResolvedValue(items);

    await expect(repository.findOpenOverdueByUserId('user-1')).resolves.toEqual(items);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.status IN (:...statuses)', {
      statuses: [InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE],
    });
  });

  it('findIssuedInPeriod keeps invoices voided since (DATEV books the original and the cancellation)', async () => {
    mockQueryBuilder.getMany.mockResolvedValue([]);

    await repository.findIssuedInPeriod(new Date('2026-11-01'), new Date('2026-11-30'));

    expect(mockQueryBuilder.where).toHaveBeenCalledWith('inv.status IN (:...statuses)', {
      statuses: [
        InvoiceStatus.ISSUED,
        InvoiceStatus.PARTIALLY_PAID,
        InvoiceStatus.OVERDUE,
        InvoiceStatus.PAID,
        InvoiceStatus.CREDITED,
        InvoiceStatus.WRITTEN_OFF,
        InvoiceStatus.VOID,
      ],
    });
  });

  it('findBySubscription excludes draft invoices', async () => {
    const items = [{ id: 'inv-1' }];

    mockQueryBuilder.getMany.mockResolvedValue(items);

    await expect(repository.findBySubscription('user-1', 'sub-1')).resolves.toEqual(items);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.status IN (:...statuses)', {
      statuses: [
        InvoiceStatus.ISSUED,
        InvoiceStatus.PARTIALLY_PAID,
        InvoiceStatus.OVERDUE,
        InvoiceStatus.PAID,
        InvoiceStatus.CREDITED,
        InvoiceStatus.WRITTEN_OFF,
        InvoiceStatus.VOID,
      ],
    });
  });

  it('findByIdAndSubscriptionId excludes draft invoices', async () => {
    mockQueryBuilder.getOne.mockResolvedValue(null);

    await expect(repository.findByIdAndSubscriptionId('inv-1', 'sub-1')).resolves.toBeNull();
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.status IN (:...statuses)', {
      statuses: [
        InvoiceStatus.ISSUED,
        InvoiceStatus.PARTIALLY_PAID,
        InvoiceStatus.OVERDUE,
        InvoiceStatus.PAID,
        InvoiceStatus.CREDITED,
        InvoiceStatus.WRITTEN_OFF,
        InvoiceStatus.VOID,
      ],
    });
  });

  it('findLatestBillableBySubscription prefers invoices linked via open positions', async () => {
    const invoice = { id: 'inv-covering', invoiceNumber: 'INV-1', status: InvoiceStatus.ISSUED };

    mockQueryBuilder.getOne.mockResolvedValue(invoice);

    await expect(repository.findLatestBillableBySubscription('sub-billed')).resolves.toEqual(invoice);
    expect(mockQueryBuilder.innerJoin).toHaveBeenCalledWith(
      expect.anything(),
      'pos',
      'pos.invoiceRefId = inv.id AND pos.subscriptionId = :subscriptionId',
      { subscriptionId: 'sub-billed' },
    );
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('pos.adjustmentNet IS NULL');
    expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('inv.createdAt', 'DESC');
    // Period-charge OP coverage found an invoice; skip adjustment-only and stamped-id lookups.
    expect(mockRepository.createQueryBuilder).toHaveBeenCalledTimes(2);
  });

  it('findBillableWithCorrections finds issued invoices that charged corrections, newest first', async () => {
    const since = new Date('2026-01-01');

    mockQueryBuilder.getMany.mockResolvedValue([{ id: 'inv-1' }]);

    await expect(repository.findBillableWithCorrections('sub-1', since)).resolves.toEqual([{ id: 'inv-1' }]);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.invoice_number IS NOT NULL');
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('pos.adjustment_net > 0');
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('pos.createdAt >= :since', { since });
    expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('inv.createdAt', 'DESC');
  });

  it('findLatestBillableBySubscription falls back to stamped subscription_id', async () => {
    const invoice = { id: 'inv-direct', invoiceNumber: 'INV-2', status: InvoiceStatus.ISSUED };

    mockQueryBuilder.getOne
      .mockResolvedValueOnce(null) // no voided period invoice
      .mockResolvedValueOnce(null) // no period-charge coverage
      .mockResolvedValueOnce(null) // no adjustment OP coverage
      .mockResolvedValueOnce(invoice);

    await expect(repository.findLatestBillableBySubscription('sub-1')).resolves.toEqual(invoice);
    expect(mockRepository.createQueryBuilder).toHaveBeenCalledTimes(4);
    expect(mockQueryBuilder.where).toHaveBeenCalledWith('inv.subscription_id = :subscriptionId', {
      subscriptionId: 'sub-1',
    });
    // An invoice settled completely by customer credit or a credit note is still the period's invoice.
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.status IN (:...statuses)', {
      statuses: expect.arrayContaining([InvoiceStatus.CREDITED, InvoiceStatus.WRITTEN_OFF, InvoiceStatus.PAID]),
    });
  });

  it('findHistoryByUserId filters paid and void statuses', async () => {
    const items = [{ id: 'inv-2' }];

    mockQueryBuilder.getMany.mockResolvedValue(items);

    await expect(repository.findHistoryByUserId('user-1')).resolves.toEqual(items);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.status IN (:...statuses)', {
      statuses: [InvoiceStatus.PAID, InvoiceStatus.CREDITED, InvoiceStatus.WRITTEN_OFF, InvoiceStatus.VOID],
    });
  });

  it('existsAuthorizedByPdfOrEffortReportStorageKey queries tenant-scoped storage keys', async () => {
    mockQueryBuilder.getCount.mockResolvedValue(1);

    await expect(repository.existsAuthorizedByPdfOrEffortReportStorageKey('sub/inv.pdf')).resolves.toBe(true);
    expect(mockQueryBuilder.where).toHaveBeenCalledWith(
      '(inv.pdf_storage_key = :storageKey OR inv.effort_report_storage_key = :storageKey)',
      { storageKey: 'sub/inv.pdf' },
    );
    expect(mockQueryBuilder.andWhere).toHaveBeenCalled();
  });

  it('delete removes invoice', async () => {
    const invoice = { id: 'inv-1', userId: 'user-1', status: InvoiceStatus.DRAFT };

    mockQueryBuilder.getOne.mockResolvedValue(invoice);

    await repository.delete('inv-1');

    expect(mockRepository.delete).toHaveBeenCalledWith('inv-1');
  });

  it('update merges and saves invoice', async () => {
    const invoice = { id: 'inv-1', userId: 'user-agent', status: InvoiceStatus.DRAFT };

    mockQueryBuilder.getOne.mockResolvedValue(invoice);

    const result = await repository.update('inv-1', { status: InvoiceStatus.ISSUED });

    expect(result.status).toBe(InvoiceStatus.ISSUED);
    expect(mockRepository.save).toHaveBeenCalled();
  });

  it('create persists new invoice', async () => {
    const dto = { userId: 'user-1', status: InvoiceStatus.DRAFT };
    const result = await repository.create(dto);

    expect(result).toEqual(dto);
    expect(mockRepository.save).toHaveBeenCalled();
  });

  it('claimForAutoPayment returns null when no row was updated', async () => {
    const updateBuilder = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 0 }),
    };

    mockRepository.createQueryBuilder.mockReturnValue(updateBuilder);

    await expect(repository.claimForAutoPayment('inv-1', 1)).resolves.toBeNull();
  });

  it('claimForAutoPayment returns invoice after successful claim', async () => {
    const invoice = { id: 'inv-1', autoPaymentStatus: 'in_progress' };
    const updateBuilder = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    mockRepository.createQueryBuilder.mockReturnValueOnce(updateBuilder).mockReturnValueOnce({
      ...createMockQueryBuilder(),
      getOne: jest.fn().mockResolvedValue(invoice),
    });

    await expect(repository.claimForAutoPayment('inv-1', 2)).resolves.toEqual(invoice);
    expect(updateBuilder.set).toHaveBeenCalledWith(
      expect.objectContaining({
        autoPaymentAttemptCount: 2,
      }),
    );
  });

  it('transitionAutoPaymentFromInProgress returns false when claim lost', async () => {
    const updateBuilder = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 0 }),
    };

    mockRepository.createQueryBuilder.mockReturnValue(updateBuilder);

    await expect(
      repository.transitionAutoPaymentFromInProgress('inv-1', {
        autoPaymentStatus: 'retrying' as never,
        autoPaymentNextRetryAt: new Date(),
      }),
    ).resolves.toBe(false);
  });

  it('sumByPlanInPeriod maps product rows including Unknown', async () => {
    mockQueryBuilder.getRawMany.mockResolvedValue([
      { planId: 'plan-1', planName: 'Basic', totalGross: '120.5' },
      { planId: 'UNKNOWN', planName: 'Unknown', totalGross: '10' },
    ]);

    const rows = await repository.sumByPlanInPeriod(new Date('2026-01-01'), new Date('2026-01-31'), 'EUR', 'user-1');

    expect(rows).toEqual([
      { planId: 'plan-1', planName: 'Basic', totalGross: 120.5 },
      { planId: 'UNKNOWN', planName: 'Unknown', totalGross: 10 },
    ]);
    expect(mockQueryBuilder.leftJoin).toHaveBeenCalled();
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.userId = :userId', { userId: 'user-1' });
  });

  it('sumByBuyerCountryInPeriod maps country rows', async () => {
    mockQueryBuilder.getRawMany.mockResolvedValue([
      { countryCode: 'DE', totalGross: '50' },
      { countryCode: 'UNKNOWN', totalGross: '5' },
    ]);

    const rows = await repository.sumByBuyerCountryInPeriod(new Date('2026-01-01'), new Date('2026-01-31'), 'EUR');

    expect(rows).toEqual([
      { countryCode: 'DE', totalGross: 50 },
      { countryCode: 'UNKNOWN', totalGross: 5 },
    ]);
    expect(mockQueryBuilder.select).toHaveBeenCalled();
  });

  it('sums revenue converted at the issue date and drops periods without any rate', async () => {
    mockQueryBuilder.getRawMany.mockResolvedValue([
      { period: new Date('2026-01-01T00:00:00Z'), totalGross: '80.5' },
      { period: new Date('2026-01-02T00:00:00Z'), totalGross: null },
    ]);

    const rows = await repository.sumPaidGrossByPeriod(new Date('2026-01-01'), new Date('2026-01-31'), 'day', 'chf');

    expect(rows).toEqual([{ period: '2026-01-01', totalGross: 80.5 }]);
    expect(mockQueryBuilder.setParameter).toHaveBeenCalledWith('fxTarget', 'CHF');
    expect(mockQueryBuilder.addSelect).toHaveBeenCalledWith(
      'SUM(billing_fx_convert(inv.total_gross, inv.currency, CAST(:fxTarget AS text), CAST(inv.issued_at AS date)))',
      'totalGross',
    );
  });

  it('lists billed gross without a rate per currency', async () => {
    mockQueryBuilder.getRawMany.mockResolvedValue([
      { currency: 'USD', amount: '1200' },
      { currency: 'JPY', amount: '0' },
    ]);

    const rows = await repository.findUnconvertedBilledInPeriod(new Date('2026-01-01'), new Date('2026-01-31'), 'EUR');

    expect(rows).toEqual([{ currency: 'USD', amount: 1200 }]);
    expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(expect.stringContaining('IS NULL'));
  });

  it('converts open balances at today and reports the ones without a rate', async () => {
    const unconvertedQb = createMockQueryBuilder();

    unconvertedQb.getRawMany.mockResolvedValue([{ currency: 'USD', amount: '40.5' }]);
    mockQueryBuilder.clone.mockReturnValue(unconvertedQb);
    mockQueryBuilder.getRawOne.mockResolvedValue({ count: '3', total: '150.25' });

    const summary = await repository.findGlobalOpenOverdueSummary('EUR');

    expect(summary).toEqual({
      count: 3,
      totalBalance: 150.25,
      currency: 'EUR',
      unconverted: [{ currency: 'USD', amount: 40.5 }],
    });
    expect(mockQueryBuilder.addSelect).toHaveBeenCalledWith(
      'COALESCE(SUM(billing_fx_convert(inv.balance_due, inv.currency, CAST(:fxTarget AS text), CURRENT_DATE)), 0)',
      'total',
    );
    expect(unconvertedQb.andWhere).toHaveBeenCalledWith(
      'billing_fx_convert(inv.balance_due, inv.currency, CAST(:fxTarget AS text), CURRENT_DATE) IS NULL',
    );
  });

  describe('the invoice of the latest period was voided', () => {
    const voided = { id: 'inv-2', status: InvoiceStatus.VOID, createdAt: new Date('2027-02-01') };

    it('never falls back to the invoice of an earlier period', async () => {
      mockQueryBuilder.getOne.mockResolvedValueOnce(voided).mockResolvedValueOnce(null);

      await expect(repository.findLatestBillableBySubscription('sub-1')).resolves.toBeNull();
      expect(mockRepository.createQueryBuilder).toHaveBeenCalledTimes(2);
      expect(mockQueryBuilder.orderBy).toHaveBeenNthCalledWith(1, 'pos.bill_until', 'DESC');
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('inv.created_at > :voidedCreatedAt', {
        voidedCreatedAt: voided.createdAt,
      });
    });

    it('uses the invoice that replaced it', async () => {
      const replacement = { id: 'inv-3', status: InvoiceStatus.ISSUED };

      mockQueryBuilder.getOne.mockResolvedValueOnce(voided).mockResolvedValueOnce(replacement);
      await expect(repository.findLatestBillableBySubscription('sub-1')).resolves.toBe(replacement);
    });

    it('is no concern while the period invoice is valid', async () => {
      mockQueryBuilder.getOne.mockResolvedValue({ id: 'inv-1', status: InvoiceStatus.PAID });
      await expect(repository.findVoidedPeriodInvoice('sub-1')).resolves.toBeNull();
    });
  });
});
