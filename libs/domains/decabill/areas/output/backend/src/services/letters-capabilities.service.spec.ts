import { LettersCapabilitiesService } from './letters-capabilities.service';

describe('LettersCapabilitiesService', () => {
  it('tells whether letters can be sent', () => {
    const availability = { available: true, provider: 'pingen', providerName: 'Pingen' };
    const capabilities = new LettersCapabilitiesService({ getAvailability: () => availability } as never);

    expect(capabilities.listCapabilities()).toEqual({ postalDelivery: availability });
  });
});
