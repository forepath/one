import { AuditLogsService } from './audit-logs.service';

describe('AuditLogsService', () => {
  const auditLogsRepository = {
    create: jest.fn().mockResolvedValue({ id: 'log-1' }),
    listByInvoiceId: jest.fn(),
    listByOfferId: jest.fn(),
    listBySupplierInvoiceId: jest.fn(),
  };
  const service = new AuditLogsService(auditLogsRepository as never);

  beforeEach(() => {
    jest.resetAllMocks();
    auditLogsRepository.create.mockResolvedValue({ id: 'log-1' });
  });

  it('persists audit log entries', async () => {
    await service.log({
      process: 'invoice.create',
      level: 'info',
      message: 'Created invoice draft',
      invoiceId: 'inv-1',
      userId: 'user-1',
      context: { totalGross: 119 },
    });

    expect(auditLogsRepository.create).toHaveBeenCalledWith({
      process: 'invoice.create',
      level: 'info',
      message: 'Created invoice draft',
      invoiceId: 'inv-1',
      userId: 'user-1',
      correlationId: undefined,
      tenantId: 'default',
      context: { totalGross: 119 },
    });
  });

  it('defaults context to empty object', async () => {
    await service.log({
      process: 'payment.init',
      level: 'warn',
      message: 'Retry',
    });

    expect(auditLogsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ context: {}, level: 'warn' }));
  });

  it('truncates correlationId to the database column length', async () => {
    const tooLong = `offer-fulfillment:${'a'.repeat(36)}:${'b'.repeat(36)}`;

    await service.log({
      process: 'offer.line.scheduled',
      level: 'info',
      message: 'Scheduled',
      correlationId: tooLong,
    });

    expect(tooLong.length).toBeGreaterThan(64);
    expect(auditLogsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: tooLong.slice(0, 64),
      }),
    );
  });

  it('listForInvoice maps repository rows', async () => {
    auditLogsRepository.listByInvoiceId.mockResolvedValue({
      items: [
        {
          id: 'log-1',
          process: 'invoice.void',
          level: 'info',
          message: 'Voided',
          context: {},
          createdAt: new Date('2025-01-01'),
        },
      ],
      total: 1,
    });

    const result = await service.listForInvoice('inv-1', 10, 0);

    expect(result.total).toBe(1);
    expect(result.items[0].process).toBe('invoice.void');
  });

  it.each([
    ['listForOffer', auditLogsRepository.listByOfferId],
    ['listForSupplierInvoice', auditLogsRepository.listBySupplierInvoiceId],
  ] as const)('%s reads its own entries', async (method, list) => {
    list.mockResolvedValue({ items: [], total: 0 });

    await expect(service[method]('id-1', 5, 10)).resolves.toEqual({ items: [], total: 0 });
    expect(list).toHaveBeenCalledWith('id-1', 5, 10);
  });
});
