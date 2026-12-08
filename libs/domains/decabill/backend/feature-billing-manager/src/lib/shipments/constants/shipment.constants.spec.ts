import { ShipmentCarrier, shipmentCarrierLabel, shipmentTrackingUrl } from './shipment.constants';

describe('shipment constants', () => {
  it('names the delivery service (Other shows the entered name)', () => {
    expect(shipmentCarrierLabel(ShipmentCarrier.DEUTSCHE_POST)).toBe('Deutsche Post');
    expect(shipmentCarrierLabel(ShipmentCarrier.OTHER, ' Local courier ')).toBe('Local courier');
    expect(shipmentCarrierLabel(ShipmentCarrier.OTHER, null)).toBe('Other');
    expect(shipmentCarrierLabel(null)).toBeNull();
  });

  it('builds tracking links for known carriers with the encoded number', () => {
    expect(shipmentTrackingUrl(ShipmentCarrier.DHL, ' 0034 0434 ')).toBe(
      'https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=0034%200434',
    );
    expect(shipmentTrackingUrl(ShipmentCarrier.UPS, '1Z999')).toBe('https://www.ups.com/track?tracknum=1Z999');
    expect(shipmentTrackingUrl(ShipmentCarrier.DPD, null)).toBeNull();
  });

  it('uses only https links stored for other carriers', () => {
    expect(shipmentTrackingUrl(ShipmentCarrier.OTHER, 'X1', 'https://courier.example/t/X1')).toBe(
      'https://courier.example/t/X1',
    );
    expect(shipmentTrackingUrl(ShipmentCarrier.OTHER, 'X1', 'javascript:alert(1)')).toBeNull();
    expect(shipmentTrackingUrl(ShipmentCarrier.OTHER, 'X1', 'http://courier.example')).toBeNull();
    expect(shipmentTrackingUrl(ShipmentCarrier.OTHER, 'X1', null)).toBeNull();
  });
});
