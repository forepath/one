import { shopAvailableLabel, shopExceedsStockAsBackorder, shopQuantityError } from './shop-quantity.util';

describe('shop quantity stock checks', () => {
  const noBackorders = { availableQuantity: 3, allowsBackorder: false };
  const backorders = { availableQuantity: 3, allowsBackorder: true };

  it('labels the quantity that can be bought, nothing when the server did not send it', () => {
    expect(shopAvailableLabel(noBackorders, 'piece')).toContain('3');
    expect(shopAvailableLabel(noBackorders, 'piece')).toContain('available');
    expect(shopAvailableLabel({}, 'piece')).toBeNull();
  });

  it('rejects more than the stock for articles without backorders, counting the cart', () => {
    expect(shopQuantityError('piece', '3', null, 0, noBackorders)).toBeNull();
    expect(shopQuantityError('piece', '4', null, 0, noBackorders)).toContain('Only');
    expect(shopQuantityError('piece', '2', null, 2, noBackorders)).toContain('in the cart');
    expect(shopQuantityError('piece', '1', null, 2, noBackorders)).toBeNull();
  });

  it('accepts more than the stock for articles with backorders and flags it as a backorder', () => {
    expect(shopQuantityError('piece', '10', null, 0, backorders)).toBeNull();
    expect(shopExceedsStockAsBackorder(backorders, '4')).toBe(true);
    expect(shopExceedsStockAsBackorder(backorders, '3')).toBe(false);
    expect(shopExceedsStockAsBackorder(noBackorders, '4')).toBe(false);
  });

  it('keeps the checks without stock information (older responses)', () => {
    expect(shopQuantityError('piece', '100', null, 0, {})).toBeNull();
    expect(shopQuantityError('piece', '6', 5, 0, null)).toContain('At most');
  });
});
