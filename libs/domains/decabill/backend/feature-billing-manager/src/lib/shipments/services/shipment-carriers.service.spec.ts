import { CARRIER_REGISTRATIONS } from '../testing/shipment-carriers.testing';

import { ShipmentCarriersService } from './shipment-carriers.service';

describe('ShipmentCarriersService', () => {
  const carriers = new ShipmentCarriersService(CARRIER_REGISTRATIONS);

  it('knows the delivery services of contributors and Other', () => {
    expect(carriers.list().map(({ code }) => code)).toEqual(['dhl', 'deutsche_post']);
    expect(['dhl', 'other', 'ups'].map((code) => carriers.isKnown(code))).toEqual([true, true, false]);
    expect(new ShipmentCarriersService().list()).toEqual([]);
  });

  it('names the delivery service (Other shows the entered name)', () => {
    expect(carriers.labelOf({ carrier: 'deutsche_post' })).toBe('Deutsche Post');
    expect(carriers.labelOf({ carrier: 'other', carrierName: ' Local courier ' })).toBe('Local courier');
    expect(carriers.labelOf({ carrier: 'other', carrierName: null })).toBe('Other');
    expect(carriers.labelOf({ carrier: null })).toBeNull();
  });

  it('shows the code of a delivery service that was removed', () => {
    expect(carriers.labelOf({ carrier: 'ups' })).toBe('ups');
    expect(carriers.trackingUrlOf({ carrier: 'ups', trackingNumber: '1Z999' })).toBeNull();
  });

  it('builds tracking links for known carriers with the encoded number', () => {
    expect(carriers.trackingUrlOf({ carrier: 'dhl', trackingNumber: ' 0034 0434 ' })).toBe(
      'https://dhl.example/track?piececode=0034%200434',
    );
    expect(carriers.trackingUrlOf({ carrier: 'deutsche_post', trackingNumber: 'A1' })).toBe(
      'https://post.example/letters/A1',
    );
    expect(carriers.trackingUrlOf({ carrier: 'dhl', trackingNumber: null })).toBeNull();
  });

  it('uses only https links stored for other carriers', () => {
    const link = (trackingUrl: string | null): string | null =>
      carriers.trackingUrlOf({ carrier: 'other', trackingNumber: 'X1', trackingUrl });

    expect(link('https://courier.example/t/X1')).toBe('https://courier.example/t/X1');
    expect(link('javascript:alert(1)')).toBeNull();
    expect(link('http://courier.example')).toBeNull();
    expect(link(null)).toBeNull();
  });
});
