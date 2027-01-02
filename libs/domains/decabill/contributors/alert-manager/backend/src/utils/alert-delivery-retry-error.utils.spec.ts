import { AlertDeliveryRetryError } from './alert-delivery-retry-error.utils';

describe('AlertDeliveryRetryError', () => {
  it('can be told apart from other errors', () => {
    expect(new AlertDeliveryRetryError('x')).toBeInstanceOf(AlertDeliveryRetryError);
    expect(new Error('x')).not.toBeInstanceOf(AlertDeliveryRetryError);
  });
});
