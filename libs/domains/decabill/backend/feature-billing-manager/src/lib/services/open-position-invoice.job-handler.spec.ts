import { OpenPositionInvoiceJobHandler } from './open-position-invoice.job-handler';

describe('OpenPositionInvoiceJobHandler', () => {
  it('two runs at the same time charge a period once', async () => {
    let waiting = [{ id: 'position-1' }];
    let previous: Promise<unknown> = Promise.resolve();
    const createAccumulatedInvoice = jest.fn(async () => {
      // The positions are marked at the end, after the invoice was issued.
      await new Promise((resolve) => setTimeout(resolve, 10));
      waiting = [];

      return { invoiceRefId: 'inv-1' };
    });
    const handler = new OpenPositionInvoiceJobHandler(
      { transaction: async (work: (manager: unknown) => unknown) => await work({}) } as never,
      {} as never,
      { findUnbilledByUserIdForUpdate: async () => waiting } as never,
      { createAccumulatedInvoice } as never,
      { log: jest.fn() } as never,
      {
        run: async (_userId: string, work: () => Promise<unknown>) => {
          const result = previous.then(work);

          previous = result;

          return await result;
        },
      } as never,
    );

    await expect(
      Promise.all([handler.processUserOpenPositions('user-1'), handler.processUserOpenPositions('user-1')]),
    ).resolves.toEqual([{ invoiceRefId: 'inv-1', skipped: false }, { skipped: true }]);
    expect(createAccumulatedInvoice).toHaveBeenCalledTimes(1);
  });
});
