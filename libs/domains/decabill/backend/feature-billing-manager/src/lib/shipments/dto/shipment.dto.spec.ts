import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { CreateShipmentDto, ListShipmentsQueryDto, ShipmentCarrierDataDto } from './shipment.dto';

const errors = <T extends object>(cls: new () => T, plain: object) =>
  validateSync(plainToInstance(cls, plain) as object, { whitelist: true, forbidNonWhitelisted: true }).map(
    (e) => e.property,
  );
const id = '11111111-1111-4111-8111-111111111111';

describe('shipment DTOs', () => {
  it('accepts carrier data and clears fields with null', () => {
    expect(errors(ShipmentCarrierDataDto, { carrier: 'dhl', trackingNumber: '0034 0434-1_2' })).toEqual([]);
    expect(errors(ShipmentCarrierDataDto, { carrier: null, trackingNumber: null, note: null })).toEqual([]);
    expect(
      errors(ShipmentCarrierDataDto, { carrier: 'other', carrierName: 'Courier', trackingUrl: 'https://c.example/1' }),
    ).toEqual([]);
  });

  it('rejects carriers that are no code, odd tracking numbers and non-https links', () => {
    expect(errors(ShipmentCarrierDataDto, { carrier: 7 })).toEqual(['carrier']);
    expect(errors(ShipmentCarrierDataDto, { carrier: 'x'.repeat(25) })).toEqual(['carrier']);
    expect(errors(ShipmentCarrierDataDto, { trackingNumber: '<script>' })).toEqual(['trackingNumber']);
    expect(errors(ShipmentCarrierDataDto, { trackingUrl: 'javascript:alert(1)' })).toEqual(['trackingUrl']);
    expect(errors(ShipmentCarrierDataDto, { trackingUrl: 'http://c.example' })).toEqual(['trackingUrl']);
  });

  it('needs request ids and validates the list query', () => {
    expect(errors(CreateShipmentDto, { requestIds: [id] })).toEqual([]);
    expect(errors(CreateShipmentDto, { requestIds: [] })).toEqual(['requestIds']);
    expect(errors(CreateShipmentDto, { requestIds: ['nope'] })).toEqual(['requestIds']);
    expect(errors(ListShipmentsQueryDto, { status: 'open', search: 'SHP', limit: '10' })).toEqual([]);
    expect(errors(ListShipmentsQueryDto, { search: ['a', 'b'] })).toEqual(['search']);
    expect(errors(ListShipmentsQueryDto, { status: 'lost' })).toEqual(['status']);
  });
});
