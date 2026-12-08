import {
  deliveryAddressLines,
  getArticleOrderLineShippedLabel,
  getArticleOrderLineWithdrawnLabel,
  getArticleOrderStatusBadgeTone,
  getShopStockStatusBadgeTone,
  isArticleOrderCancellable,
} from './shop-labels';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../billing-country-options', () => ({
  getCountryDisplayName: (code: string) => (code === 'DE' ? 'Germany' : code),
}));

describe('shop labels', () => {
  it('allows cancelling only orders that were not invoiced', () => {
    expect(isArticleOrderCancellable('pending_confirmation')).toBe(true);
    expect(isArticleOrderCancellable('backordered')).toBe(true);
    expect(isArticleOrderCancellable('confirmed')).toBe(false);
    expect(isArticleOrderCancellable('shipped')).toBe(false);
    expect(isArticleOrderCancellable('pending_confirmation', 'invoice-1')).toBe(false);
  });

  it('labels withdrawn and shipped order lines', () => {
    expect(getArticleOrderLineWithdrawnLabel()).toBe('Withdrawn');
    expect(getArticleOrderLineShippedLabel()).toBe('Shipped');
  });

  it('maps statuses to badge tones', () => {
    expect(getArticleOrderStatusBadgeTone('shipped')).toBe('success');
    expect(getArticleOrderStatusBadgeTone('declined')).toBe('danger');
    expect(getShopStockStatusBadgeTone('backorder')).toBe('warning');
    expect(getShopStockStatusBadgeTone('out_of_stock')).toBe('danger');
  });

  it('renders delivery addresses line by line without empty lines', () => {
    expect(
      deliveryAddressLines({
        recipientName: 'Jane Doe',
        company: ' ',
        addressLine1: 'Main St 1',
        postalCode: '10115',
        city: 'Berlin',
        country: 'DE',
      }),
    ).toEqual([
      { text: 'Jane Doe', kind: 'title' },
      { text: 'Main St 1', kind: 'line' },
      { text: '10115 Berlin', kind: 'line' },
      { text: 'Germany', kind: 'line' },
    ]);
    expect(
      deliveryAddressLines({
        recipientName: 'John Roe',
        addressLine1: '1 Market St',
        postalCode: '94105',
        city: 'San Francisco',
        state: 'CA',
        country: 'DE',
      }),
    ).toEqual([
      { text: 'John Roe', kind: 'title' },
      { text: '1 Market St', kind: 'line' },
      { text: '94105 San Francisco', kind: 'line' },
      { text: 'CA, Germany', kind: 'line' },
    ]);
    expect(
      deliveryAddressLines({
        company: 'Acme GmbH',
        recipientName: 'Jane Doe',
        addressLine1: 'Main St 1',
        postalCode: '10115',
        city: 'Berlin',
        country: 'DE',
        phone: '+49 30 123',
      }).map((line) => `${line.kind}:${line.text}`),
    ).toEqual([
      'title:Acme GmbH',
      'line:Jane Doe',
      'line:Main St 1',
      'line:10115 Berlin',
      'line:Germany',
      'phone:+49 30 123',
    ]);
    expect(deliveryAddressLines(null)).toEqual([]);
  });
});
