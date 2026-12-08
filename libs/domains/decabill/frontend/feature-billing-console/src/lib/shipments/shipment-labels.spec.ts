import {
  getShipmentCarrierLabel,
  getShipmentStatusBadgeTone,
  isShipmentCarrierFormValid,
  shipmentCarrierDto,
  shipmentCarrierText,
  validateShipmentCarrierForm,
  type ShipmentCarrierForm,
} from './shipment-labels';

describe('shipment labels', () => {
  const form = (patch: Partial<ShipmentCarrierForm>): ShipmentCarrierForm => ({
    carrier: '',
    carrierName: '',
    trackingNumber: '',
    trackingUrl: '',
    note: '',
    ...patch,
  });

  it('names the carriers', () => {
    expect(getShipmentCarrierLabel('dhl')).toBe('DHL');
    expect(getShipmentCarrierLabel('deutsche_post')).toBe('Deutsche Post');
    expect(getShipmentCarrierLabel('fedex')).toBe('FedEx');
    expect(getShipmentCarrierLabel('other')).toBe('Other');
    expect(getShipmentCarrierLabel(null)).toBe('');
    expect(shipmentCarrierText({ carrier: 'other', carrierName: 'Courier', carrierLabel: null })).toBe('Courier');
    expect(shipmentCarrierText({ carrier: 'ups', carrierName: null, carrierLabel: 'UPS' })).toBe('UPS');
  });

  it('maps statuses to badge tones', () => {
    expect(getShipmentStatusBadgeTone('open')).toBe('warning');
    expect(getShipmentStatusBadgeTone('shipped')).toBe('info');
    expect(getShipmentStatusBadgeTone('delivered')).toBe('success');
  });

  it('applies the ship rules', () => {
    expect(isShipmentCarrierFormValid(form({}), false)).toBe(true);
    expect(validateShipmentCarrierForm(form({}), true).carrier).not.toBeNull();
    expect(validateShipmentCarrierForm(form({ carrier: 'dhl' }), true).trackingNumber).not.toBeNull();
    expect(isShipmentCarrierFormValid(form({ carrier: 'dhl', trackingNumber: '00340 434_1-2' }), true)).toBe(true);
    expect(
      validateShipmentCarrierForm(form({ carrier: 'dhl', trackingNumber: '12/34' }), true).trackingNumber,
    ).not.toBeNull();
    expect(validateShipmentCarrierForm(form({ carrier: 'other' }), true).carrierName).not.toBeNull();
    expect(isShipmentCarrierFormValid(form({ carrier: 'other', carrierName: 'Own delivery' }), true)).toBe(true);
    expect(
      validateShipmentCarrierForm(form({ carrier: 'other', carrierName: 'X', trackingUrl: 'http://x.test' }), true)
        .trackingUrl,
    ).not.toBeNull();
    expect(
      validateShipmentCarrierForm(
        form({ carrier: 'other', carrierName: 'X', trackingUrl: 'https://localhost/track/1' }),
        true,
      ).trackingUrl,
    ).not.toBeNull();
    expect(
      validateShipmentCarrierForm(form({ carrier: 'other', carrierName: 'X', trackingUrl: 'https://x.test/1' }), true)
        .trackingUrl,
    ).toBeNull();
  });

  it('sends carrier name and tracking link only for other carriers', () => {
    expect(
      shipmentCarrierDto(
        form({ carrier: 'dhl', carrierName: 'ignored', trackingNumber: ' 123 ', trackingUrl: 'https://x.test' }),
      ),
    ).toEqual({ carrier: 'dhl', carrierName: null, trackingNumber: '123', trackingUrl: null, note: null });
    expect(
      shipmentCarrierDto(form({ carrier: 'other', carrierName: ' Courier ', trackingUrl: 'https://x.test/1' })),
    ).toEqual({
      carrier: 'other',
      carrierName: 'Courier',
      trackingNumber: null,
      trackingUrl: 'https://x.test/1',
      note: null,
    });
  });
});
