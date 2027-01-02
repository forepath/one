import { OUTPUT_API } from '@decabill/output-api';

import { PaymentProcessorFactory } from '../../payment-processors/payment-processor.factory';

import { CustomerChannelsService } from './customer-channels.service';

describe('CustomerChannelsService', () => {
  const output = { getPostalAvailability: jest.fn() };
  const processors = { getProcessor: jest.fn() };
  const moduleRef = {
    get: (type: unknown) =>
      new Map<unknown, unknown>([
        [OUTPUT_API, output],
        [PaymentProcessorFactory, processors],
      ]).get(type),
  };
  const service = new CustomerChannelsService(moduleRef as never);

  it('offers letters when a provider is configured', () => {
    output.getPostalAvailability.mockReturnValueOnce({ available: true }).mockReturnValueOnce({ available: false });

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
