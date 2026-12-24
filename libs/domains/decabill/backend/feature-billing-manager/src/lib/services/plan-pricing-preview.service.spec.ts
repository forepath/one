import { previewPriceVariant } from './plan-pricing-preview.service';

describe('previewPriceVariant', () => {
  it('previews customer cloud prices with a chosen account, a flagged offer line or a required plan', () => {
    expect(previewPriceVariant({ customerCloudAccountMode: 'optional' }, { customerCloudAccountId: 'acc-1' })).toBe(
      'customer_cloud',
    );
    expect(previewPriceVariant({ customerCloudAccountMode: 'optional' }, {}, true)).toBe('customer_cloud');
    expect(previewPriceVariant({ customerCloudAccountMode: 'required' }, {})).toBe('customer_cloud');
  });

  it('keeps standard prices otherwise (prohibited plans ignore the flag and accounts)', () => {
    expect(previewPriceVariant({ customerCloudAccountMode: 'optional' }, {})).toBe('standard');
    expect(
      previewPriceVariant({ customerCloudAccountMode: 'prohibited' }, { customerCloudAccountId: 'acc-1' }, true),
    ).toBe('standard');
  });
});
