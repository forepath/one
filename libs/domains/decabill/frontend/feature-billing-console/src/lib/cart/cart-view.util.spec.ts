import type { CartItem, CartTotals } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  cartLineNowNet,
  cartPlanConfigFacts,
  cartPromotionText,
  cartRecurringDueLabel,
  cartRecurringGroups,
  cartTotalsLeadingRows,
  cartTotalsSummary,
} from './cart-view.util';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

describe('cartLineNowNet', () => {
  it('adds the setup fee to the first charge and stays empty without a price', () => {
    expect(cartLineNowNet({ dueNowNet: 11, setupNet: 5 } as CartItem)).toBe(16);
    expect(cartLineNowNet({ dueNowNet: 11 } as CartItem)).toBe(11);
    expect(cartLineNowNet({ dueNowNet: null, setupNet: 5 } as CartItem)).toBeNull();
  });
});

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

describe('cartRecurringGroups', () => {
  const planLine = (recurringNet: number | null, type: string, taxRate = 19, value = 1, currency = 'EUR') =>
    ({
      currency,
      recurringNet,
      taxRate,
      plan: { billingIntervalType: type, billingIntervalValue: value },
    }) as unknown as CartItem;

  it('gives each interval its net subtotal, taxes per rate and gross total', () => {
    const groups = cartRecurringGroups(
      [
        planLine(10, 'month'),
        planLine(5, 'month', 7),
        planLine(100, 'year'),
        planLine(40, 'once'),
        planLine(null, 'month'),
        { currency: 'EUR', recurringNet: null, taxRate: 19, article: {} } as unknown as CartItem,
        planLine(7, 'month', 19, 1, 'USD'),
      ],
      'EUR',
    );

    expect(groups).toHaveLength(2);
    expect(groups[0].summary).toEqual({
      subtotalNet: 15,
      taxRows: [
        { taxRate: 7, taxAmount: 0.35 },
        { taxRate: 19, taxAmount: 1.9 },
      ],
      totalGross: 17.25,
    });
    expect(groups[1].summary).toEqual({ subtotalNet: 100, taxRows: [{ taxRate: 19, taxAmount: 19 }], totalGross: 119 });
  });

  it('has no groups without recurring plans', () => {
    expect(cartRecurringGroups([planLine(40, 'once')], 'EUR')).toEqual([]);
  });
});

describe('cartRecurringDueLabel', () => {
  const line = (type: string, value = 1, recurringNet: number | null = 10) =>
    ({ recurringNet, plan: { billingIntervalType: type, billingIntervalValue: value } }) as unknown as CartItem;

  it('names the interval of the recurring price', () => {
    expect(cartRecurringDueLabel(line('month'))).toBe('Monthly (net)');
  });

  it('has no label for one-time plans and lines without a recurring price', () => {
    expect(cartRecurringDueLabel(line('once'))).toBeNull();
    expect(cartRecurringDueLabel(line('month', 1, null))).toBeNull();
  });
});

describe('cartPlanConfigFacts', () => {
  it('lists provider, location, server type and operating system', () => {
    const item = {
      plan: {
        requestedConfig: { provider: 'hetzner', location: 'fsn1', serverType: 'cx22', osImage: 'ubuntu-24.04' },
      },
    } as unknown as CartItem;

    expect(cartPlanConfigFacts(item, [{ id: 'hetzner', displayName: 'Hetzner' }])).toEqual([
      'Hetzner',
      'fsn1',
      'cx22',
      'Ubuntu 24.04',
    ]);
  });
});
