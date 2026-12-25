import { creditedNetOf, creditFromInvoiceSnapshot } from './credit-snapshot.util';

describe('creditFromInvoiceSnapshot', () => {
  it('uses the rate of the largest positive line and caps at the invoiced net', () => {
    expect(
      creditFromInvoiceSnapshot(
        { subtotalNet: 80, resolvedTaxRate: 7 },
        [
          { lineNet: 100, taxRate: 19 },
          { lineNet: -20, taxRate: 19 },
          { lineNet: 5, taxRate: 7 },
        ],
        120,
      ),
    ).toEqual({ net: 80, tax: 15.2, gross: 95.2, taxRate: 19 });
  });

  it('leaves out what earlier credit notes gave back', () => {
    const credited = creditedNetOf([{ creditNet: '30.00' }, { creditNet: 20 }, {}]);
    const lines = [{ lineNet: 80, taxRate: 19 }];

    expect(credited).toBe(50);
    expect(creditFromInvoiceSnapshot({ subtotalNet: 80 }, lines as never, 100, credited).net).toBe(30);
    expect(creditFromInvoiceSnapshot({ subtotalNet: 40 }, lines as never, 100, credited).net).toBe(0);
  });

  it('falls back to the invoice rate and never credits negative amounts', () => {
    expect(creditFromInvoiceSnapshot({ subtotalNet: 50, resolvedTaxRate: 0 }, [], 10)).toEqual({
      net: 10,
      tax: 0,
      gross: 10,
      taxRate: 0,
    });
    expect(creditFromInvoiceSnapshot({ subtotalNet: 50, resolvedTaxRate: 19 }, [], -5).net).toBe(0);
  });
});
