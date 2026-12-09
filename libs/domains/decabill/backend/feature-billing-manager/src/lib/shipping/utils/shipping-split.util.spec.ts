import { TaxCategory } from '../../constants/tax-category.constants';

import { goodsWeightKg, splitShippingByTaxCategory } from './shipping-split.util';

describe('splitShippingByTaxCategory', () => {
  it('puts everything on the one category of single-rate goods', () => {
    expect(
      splitShippingByTaxCategory(4.9, [{ taxCategory: TaxCategory.STANDARD, net: 80 }], TaxCategory.STANDARD),
    ).toEqual([{ taxCategory: TaxCategory.STANDARD, net: 4.9 }]);
  });

  it('shares mixed rates proportionally to the goods and always adds up to the charge', () => {
    const shares = splitShippingByTaxCategory(
      5,
      [
        { taxCategory: TaxCategory.STANDARD, net: 20 },
        { taxCategory: TaxCategory.REDUCED, net: 10 },
        { taxCategory: TaxCategory.STANDARD, net: 10 },
      ],
      TaxCategory.STANDARD,
    );

    expect(shares).toEqual([
      { taxCategory: TaxCategory.STANDARD, net: 3.75 },
      { taxCategory: TaxCategory.REDUCED, net: 1.25 },
    ]);

    const odd = splitShippingByTaxCategory(
      1,
      [
        { taxCategory: TaxCategory.STANDARD, net: 1 },
        { taxCategory: TaxCategory.REDUCED, net: 2 },
      ],
      TaxCategory.STANDARD,
    );

    expect(Math.round(odd.reduce((sum, share) => sum + share.net, 0) * 100)).toBe(100);
  });

  it('returns nothing for a free charge and falls back for goods without value', () => {
    expect(
      splitShippingByTaxCategory(0, [{ taxCategory: TaxCategory.STANDARD, net: 5 }], TaxCategory.STANDARD),
    ).toEqual([]);
    expect(splitShippingByTaxCategory(3, [], TaxCategory.REDUCED)).toEqual([
      { taxCategory: TaxCategory.REDUCED, net: 3 },
    ]);
  });
});

describe('goodsWeightKg', () => {
  it('sums weight times quantity, articles without weight count as 0', () => {
    expect(
      goodsWeightKg([
        { weightKg: '1.25', quantity: 2 },
        { weightKg: null, quantity: 5 },
        { weightKg: 0.1, quantity: 3 },
      ]),
    ).toBe(2.8);
  });
});
