import { CatalogPriceTargetType } from '../constants/catalog-price.constants';

import { catalogPriceDecimals, isCatalogPriceTargetType, roundToDecimals } from './catalog-price.utils';

describe('catalog price constants', () => {
  it('uses the minor units of the currency for prices and two more places for meter unit prices', () => {
    expect(catalogPriceDecimals(CatalogPriceTargetType.SERVICE_PLAN, 'USD')).toBe(2);
    expect(catalogPriceDecimals(CatalogPriceTargetType.PROMOTION, 'JPY')).toBe(0);
    expect(catalogPriceDecimals(CatalogPriceTargetType.ADDON, 'KWD')).toBe(3);
    expect(catalogPriceDecimals(CatalogPriceTargetType.METER, 'USD')).toBe(4);
    expect(catalogPriceDecimals(CatalogPriceTargetType.SERVICE_PLAN_METER, 'JPY')).toBe(2);
    expect(catalogPriceDecimals(CatalogPriceTargetType.ADDON_METER, 'KWD')).toBe(4);
  });

  it('rounds half away from zero without binary artefacts', () => {
    expect(roundToDecimals(1.005, 2)).toBe(1.01);
    expect(roundToDecimals(-1.005, 2)).toBe(-1.01);
    expect(roundToDecimals(1234.5, 0)).toBe(1235);
    expect(roundToDecimals(-0.0001, 2)).toBe(0);
    expect(Object.is(roundToDecimals(-0.0001, 2), -0)).toBe(false);
  });

  it('recognizes the target types', () => {
    expect(isCatalogPriceTargetType('service_type_meter')).toBe(true);
    expect(isCatalogPriceTargetType('plan')).toBe(false);
    expect(isCatalogPriceTargetType(undefined)).toBe(false);
  });
});
