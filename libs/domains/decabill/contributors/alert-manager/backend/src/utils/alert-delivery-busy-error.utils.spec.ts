import { AlertDeliveryBusyError } from './alert-delivery-busy-error.utils';

describe('AlertDeliveryBusyError', () => {
  it('can be told apart from other errors', () => {
    expect(new AlertDeliveryBusyError('x')).toBeInstanceOf(AlertDeliveryBusyError);
    expect(new Error('x')).not.toBeInstanceOf(AlertDeliveryBusyError);
  });
});
