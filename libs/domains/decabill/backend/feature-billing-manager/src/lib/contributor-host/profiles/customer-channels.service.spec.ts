import { PaymentProcessorFactory } from '../../payment-processors/payment-processor.factory';
import { PostalProviderFactory } from '../../postal-providers/postal-provider.factory';

import { CustomerChannelsService } from './customer-channels.service';

describe('CustomerChannelsService', () => {
  const postal = { getDefaultConfiguredProvider: jest.fn() };
  const processors = { getProcessor: jest.fn() };
  const moduleRef = {
    get: (type: unknown) =>
      new Map<unknown, unknown>([
        [PostalProviderFactory, postal],
        [PaymentProcessorFactory, processors],
      ]).get(type),
  };
  const service = new CustomerChannelsService(moduleRef as never);

  it('offers letters when a provider is configured', () => {
    postal.getDefaultConfiguredProvider.mockReturnValueOnce({}).mockReturnValueOnce(null);

    expect(service.isPostalDeliveryAvailable()).toBe(true);
    expect(service.isPostalDeliveryAvailable()).toBe(false);
  });

  it('offers automatic payments when the default payment provider can', () => {
    processors.getProcessor.mockReturnValueOnce({ supportsAutoPayment: () => true }).mockImplementationOnce(() => {
      throw new Error('unknown');
    });

    expect(service.supportsAutoPayment()).toBe(true);
    expect(service.supportsAutoPayment()).toBe(false);
  });
});
