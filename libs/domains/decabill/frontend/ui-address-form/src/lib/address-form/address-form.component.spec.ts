import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AddressFormComponent } from './address-form.component';

describe('AddressFormComponent', () => {
  let fixture: ComponentFixture<AddressFormComponent>;
  const host = (): HTMLElement => fixture.nativeElement;
  const field = (id: string): HTMLInputElement => host().querySelector<HTMLInputElement>(`#customer${id}`)!;
  const render = async (inputs: Record<string, unknown> = {}): Promise<void> => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(AddressFormComponent);
    await render({
      idPrefix: 'customer',
      countries: [
        { code: 'DE', name: 'Germany' },
        { code: 'NL', name: 'Netherlands' },
      ],
      value: {
        addressLine1: 'Main Street 1',
        addressLine2: '',
        postalCode: '10115',
        city: 'Berlin',
        state: '',
        country: 'DE',
      },
    });
  });

  it('shows the address', () => {
    expect(field('Line1').value).toBe('Main Street 1');
    expect(field('PostalCode').value).toBe('10115');
    expect(field('Country').value).toBe('DE');
  });

  it('reports a change with the rest of the address', () => {
    field('City').value = 'Potsdam';
    field('City').dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.value()).toMatchObject({ addressLine1: 'Main Street 1', city: 'Potsdam' });
  });

  it('gives a hint when the postal code does not fit the country', async () => {
    expect(host().textContent).not.toContain('for example');

    field('Country').value = 'NL';
    field('Country').dispatchEvent(new Event('change'));
    await render();

    expect(host().textContent).toContain('for example 1011 AB');
  });

  it('can be required and switched off', async () => {
    expect(field('Line1').required).toBe(false);
    await render({ required: true, disabled: true });

    expect(field('Line1').required).toBe(true);
    expect(field('Line2').required).toBe(false);
    expect(field('City').disabled).toBe(true);
  });
});
