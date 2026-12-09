import type { ArticleOrderWithdrawResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  deliveryAddressLines,
  formatArticleOrderWithdrawalResult,
  getArticleOrderLineShippedLabel,
  getArticleOrderLineWithdrawnLabel,
  getArticleOrderStatusBadgeTone,
  getArticleOrderStatusLabel,
  getShopStockStatusBadgeTone,
  isArticleOrderCancellable,
  isArticleOrderWithdrawable,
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

  it('labels the withdrawn status', () => {
    expect(getArticleOrderStatusLabel('withdrawn')).toBe('Withdrawn');
    expect(getArticleOrderStatusBadgeTone('withdrawn')).toBe('neutral');
  });

  it('allows withdrawing only when the server says so', () => {
    expect(isArticleOrderWithdrawable({ withdrawalEligibility: { canWithdraw: true, phase: 'unfulfilled' } })).toBe(
      true,
    );
    expect(
      isArticleOrderWithdrawable({ withdrawalEligibility: { canWithdraw: false, phase: 'fulfillment_started' } }),
    ).toBe(false);
    expect(isArticleOrderWithdrawable({ withdrawalEligibility: null })).toBe(false);
    expect(isArticleOrderWithdrawable(null)).toBe(false);
  });

  describe('formatArticleOrderWithdrawalResult', () => {
    const response = (result: ArticleOrderWithdrawResponse['withdrawalResult']) =>
      ({ orderNumber: 'ORD-2026-00001', currency: 'EUR', withdrawalResult: result }) as ArticleOrderWithdrawResponse;

    it('says only that the order was withdrawn when nothing was invoiced', () => {
      expect(
        formatArticleOrderWithdrawalResult(response({ invoiceOutcome: 'none', paymentRefundStatus: 'not_applicable' })),
      ).toBe('Order ORD-2026-00001 was withdrawn.');
    });

    it('mentions the voided invoice', () => {
      expect(
        formatArticleOrderWithdrawalResult(
          response({ invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' }),
        ),
      ).toBe('Order ORD-2026-00001 was withdrawn. The open invoice was voided.');
    });

    it('mentions credit notes, amount and refund state of a paid invoice', () => {
      const text = formatArticleOrderWithdrawalResult(
        response({
          invoiceOutcome: 'credited',
          refundGross: 11.9,
          creditNoteNumbers: ['CN-1', 'CN-2'],
          paymentRefundStatus: 'pending',
        }),
      );

      expect(text).toContain('credit note CN-1, CN-2');
      expect(text).toContain('11.90');
      expect(text).toContain('is being processed');
      expect(
        formatArticleOrderWithdrawalResult(response({ invoiceOutcome: 'credited', paymentRefundStatus: 'failed' })),
      ).toContain('The paid amount was credited. The automatic refund could not be completed');
    });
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
