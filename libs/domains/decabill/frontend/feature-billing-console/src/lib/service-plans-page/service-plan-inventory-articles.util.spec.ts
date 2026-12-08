import {
  areServicePlanInventoryArticleRowsValid,
  isDuplicateServicePlanInventoryArticle,
  isValidServicePlanInventoryQuantity,
  servicePlanInventoryArticleRowsFromPlan,
  servicePlanInventoryArticlesForSubmit,
} from './service-plan-inventory-articles.util';

describe('service plan inventory articles', () => {
  it('accepts positive quantities with up to three decimals', () => {
    expect(isValidServicePlanInventoryQuantity(1)).toBe(true);
    expect(isValidServicePlanInventoryQuantity(0.125)).toBe(true);
    expect(isValidServicePlanInventoryQuantity(0.1 + 0.2)).toBe(false);
    expect(isValidServicePlanInventoryQuantity(1.2345)).toBe(false);
    expect(isValidServicePlanInventoryQuantity(0)).toBe(false);
    expect(isValidServicePlanInventoryQuantity(-1)).toBe(false);
    expect(isValidServicePlanInventoryQuantity(null)).toBe(false);
  });

  it('requires complete rows with unique articles (max 50)', () => {
    expect(areServicePlanInventoryArticleRowsValid([])).toBe(true);
    expect(
      areServicePlanInventoryArticleRowsValid([
        { articleId: 'a', quantity: 1, mode: 'per_period' },
        { articleId: 'b', quantity: 2.5, mode: 'per_period' },
      ]),
    ).toBe(true);
    expect(areServicePlanInventoryArticleRowsValid([{ articleId: null, quantity: 1, mode: 'per_period' }])).toBe(false);
    expect(areServicePlanInventoryArticleRowsValid([{ articleId: 'a', quantity: null, mode: 'per_period' }])).toBe(
      false,
    );
    expect(
      areServicePlanInventoryArticleRowsValid([
        { articleId: 'a', quantity: 1, mode: 'per_period' },
        { articleId: 'a', quantity: 2, mode: 'per_period' },
      ]),
    ).toBe(false);
    expect(
      areServicePlanInventoryArticleRowsValid(
        Array.from({ length: 51 }, (_, index) => ({
          articleId: `a${index}`,
          quantity: 1,
          mode: 'per_period' as const,
        })),
      ),
    ).toBe(false);
  });

  it('flags repeated articles from the second occurrence on', () => {
    const rows = [
      { articleId: 'a', quantity: 1, mode: 'per_period' as const },
      { articleId: 'a', quantity: 2, mode: 'per_period' as const },
    ];

    expect(isDuplicateServicePlanInventoryArticle(rows, 0)).toBe(false);
    expect(isDuplicateServicePlanInventoryArticle(rows, 1)).toBe(true);
  });

  it('maps plan responses to rows and rows back to the payload', () => {
    const rows = servicePlanInventoryArticleRowsFromPlan([
      { articleId: 'a', quantity: 2 },
      { articleId: 'c', quantity: 1, mode: 'lending' },
    ]);

    expect(rows).toEqual([
      { articleId: 'a', quantity: 2, mode: 'per_period' },
      { articleId: 'c', quantity: 1, mode: 'lending' },
    ]);
    expect(servicePlanInventoryArticleRowsFromPlan(undefined)).toEqual([]);
    expect(servicePlanInventoryArticlesForSubmit([...rows, { articleId: 'b', quantity: 0.5, mode: 'once' }])).toEqual([
      { articleId: 'a', quantity: 2, mode: 'per_period' },
      { articleId: 'c', quantity: 1, mode: 'lending' },
      { articleId: 'b', quantity: 0.5, mode: 'once' },
    ]);
  });
});
