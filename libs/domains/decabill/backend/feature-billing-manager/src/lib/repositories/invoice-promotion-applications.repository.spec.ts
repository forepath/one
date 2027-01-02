import { InvoicePromotionApplicationsRepository } from './invoice-promotion-applications.repository';

describe('InvoicePromotionApplicationsRepository', () => {
  const orm = {
    create: jest.fn((rows: unknown) => rows),
    save: jest.fn(async (rows: unknown) => rows),
    find: jest.fn(),
    count: jest.fn(),
  };
  const repository = new InvoicePromotionApplicationsRepository(orm as never);

  it('stores what an invoice took from promotions', async () => {
    const rows = [{ invoiceId: 'inv-1', redemptionId: 'red-1', amountAppliedNet: 5 }];

    await expect(repository.createMany(rows)).resolves.toEqual(rows);
  });

  it('reads them with the redemption and its promotion', async () => {
    orm.find.mockResolvedValue([]);
    await repository.findByInvoiceId('inv-1');

    expect(orm.find).toHaveBeenCalledWith({
      where: { invoiceId: 'inv-1' },
      relations: { redemption: { promotion: true } },
    });
  });

  it('tells whether an invoice has any', async () => {
    orm.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(repository.hasApplicationsForInvoice('inv-1')).resolves.toBe(true);
    await expect(repository.hasApplicationsForInvoice('inv-2')).resolves.toBe(false);
  });
});
