import { TestBed } from '@angular/core/testing';

import { emptyShipmentCarrierForm } from '../shipment-labels';

import { ShipmentCarrierFieldsComponent } from './shipment-carrier-fields.component';

describe('ShipmentCarrierFieldsComponent', () => {
  const setup = (carrier: string) => {
    const fixture = TestBed.createComponent(ShipmentCarrierFieldsComponent);

    fixture.componentRef.setInput('form', { ...emptyShipmentCarrierForm(), carrier });
    fixture.componentRef.setInput('carriers', [{ code: 'dhl', label: 'DHL' }]);
    fixture.componentRef.setInput('forShipping', true);
    fixture.detectChanges();

    return fixture;
  };

  it('offers the delivery services of the server and "Other"', () => {
    const options = setup('').componentInstance.options();

    expect(options.map(({ label }) => label)).toEqual(['DHL', 'Other']);
  });

  it('asks for a name only for other services and for a tracking number only for known ones', () => {
    const known = setup('dhl');
    const other = setup('other');
    const nameOf = ({ nativeElement }: typeof known) =>
      (nativeElement as HTMLElement).querySelector('[data-testid="shipment-carrier-name"]');

    expect([nameOf(known), nameOf(other)]).toEqual([null, expect.anything()]);
    expect([
      known.componentInstance.trackingNumberRequired(),
      other.componentInstance.trackingNumberRequired(),
    ]).toEqual([true, false]);
  });
});
