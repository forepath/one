import type { CartTotals } from '@forepath/decabill/frontend/data-access-billing-console';

import { cartPromotionText, cartTotalsLeadingRows, cartTotalsSummary } from './cart-view.util';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

describe('cart totals', () => {
  const totals = {
    currency: 'EUR',
    subtotalNet: 70,
    discountNet: 7,
    taxBreakdown: [{ taxRate: 19, taxAmount: 11.97 }],
    taxTotal: 11.97,
    totalGross: 74.97,
    taxNote: null,
  } as CartTotals;

  it('shows the subtotal after the discount (the taxed amount)', () => {
    expect(cartTotalsSummary(totals)).toEqual({
      subtotalNet: 63,
      taxRows: [{ taxRate: 19, taxAmount: 11.97 }],
      totalGross: 74.97,
    });
  });

  it('lists the product total and the discount above the subtotal', () => {
    expect(cartTotalsLeadingRows(totals).map((row) => row.amount)).toEqual([70, -7]);
  });

  it('has no leading rows without a discount', () => {
    expect(cartTotalsLeadingRows({ ...totals, discountNet: 0 })).toEqual([]);
    expect(cartTotalsSummary({ ...totals, discountNet: 0 }).subtotalNet).toBe(70);
  });

  it('adds shipping between the discount and the subtotal (the subtotal includes it)', () => {
    const shipped = { ...totals, shippingNet: 4.9 };

    expect(cartTotalsLeadingRows(shipped).map((row) => row.amount)).toEqual([70, -7, 4.9]);
    expect(cartTotalsLeadingRows(shipped).at(-1)?.borderBottom).toBe(true);
    expect(cartTotalsSummary(shipped).subtotalNet).toBe(67.9);
  });

  it('shows free shipping as text, also without a discount', () => {
    const rows = cartTotalsLeadingRows({ ...totals, discountNet: 0, shippingNet: 0, shippingFree: true });

    expect(rows.map((row) => row.text ?? row.amount)).toEqual([70, 'Free']);
  });
});

describe('cartPromotionText', () => {
  it('localizes the advantage from its values instead of the English server text', () => {
    const text = cartPromotionText({
      promotion: { advantageType: 'percentage', percent: 10, periods: 2 },
      promotionSummary: 'SERVER TEXT',
    });

    expect(text).not.toBe('SERVER TEXT');
    expect(text).toContain('10');
  });

  it('falls back to the server text without values', () => {
    expect(cartPromotionText({ promotion: null, promotionSummary: 'x' })).toBe('x');
  });
});
