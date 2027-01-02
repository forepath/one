import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import type { LineItemTaxOption, LineItemValue } from '../types/line-item.types';

import { LineItemDetailsDirective, LineItemEndDirective, LineItemStartDirective } from './line-items-slots.directive';
import { LineItemsComponent } from './line-items.component';

@Component({
  imports: [LineItemsComponent, LineItemStartDirective, LineItemDetailsDirective, LineItemEndDirective],
  template: `
    <decabill-line-items
      idPrefix="bill"
      minLines="1"
      [withUnit]="withUnit()"
      [lines]="lines()"
      [taxOptions]="options"
      (removed)="removed = $event"
    >
      <ng-template [decabillLineItemStart]="lines()" let-i="index"
        ><p class="start">{{ i }}</p></ng-template
      >
      <ng-template [decabillLineItemDetails]="lines()" let-line
        ><p class="details">{{ line.taxCategory }}</p></ng-template
      >
      <ng-template [decabillLineItemEnd]="lines()" let-line
        ><p class="end">{{ line.quantity * line.unitPriceNet }}</p></ng-template
      >
    </decabill-line-items>
  `,
})
class HostComponent {
  readonly withUnit = signal(false);
  readonly lines = signal<LineItemValue[]>([]);
  readonly options: LineItemTaxOption[] = [
    { value: 'standard', label: 'Standard (19%)' },
    { value: 'custom', label: 'Other' },
  ];
  removed: number | null = null;
}

describe('LineItemsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const all = (selector: string): HTMLElement[] => [...fixture.nativeElement.querySelectorAll(selector)];
  const field = (id: string): HTMLInputElement => fixture.nativeElement.querySelector(`#bill${id}`);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const line = (description: string): LineItemValue => ({
    description,
    quantity: 2,
    unitPriceNet: 10,
    taxCategory: 'standard',
  });

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.lines.set([line('Support'), line('Travel')]);
    await settle();
  });

  it('shows every line with its slots', () => {
    expect(field('LineDesc0').value).toBe('Support');
    expect(field('LineDesc1').value).toBe('Travel');
    expect(fixture.nativeElement.textContent).toContain('Line 2');
    expect(all('.start').map((slot) => slot.textContent)).toEqual(['0', '1']);
    expect(all('.details')).toHaveLength(2);
    expect(all('.end')[0].textContent).toBe('20');
  });

  it('writes changes into the line and updates the slots', async () => {
    field('LinePrice1').value = '15';
    field('LinePrice1').dispatchEvent(new Event('input'));
    await settle();

    expect(Number(fixture.componentInstance.lines()[1].unitPriceNet)).toBe(15);
    expect(all('.end').map((slot) => slot.textContent)).toEqual(['20', '30']);
  });

  it('asks for the rate only for another VAT rate', async () => {
    expect(field('LineTaxRate0')).toBeNull();

    field('LineTax0_custom').click();
    await settle();

    expect(fixture.componentInstance.lines()[0].taxCategory).toBe('custom');
    expect(field('LineTaxRate0')).not.toBeNull();
    expect(field('LineTaxRate1')).toBeNull();
  });

  it('reports the line to remove and keeps the last ones', async () => {
    const buttons = (): HTMLElement[] => all('button[aria-label="Remove line"]');

    buttons()[1].click();
    expect(fixture.componentInstance.removed).toBe(1);

    fixture.componentInstance.lines.set([line('Support')]);
    await settle();
    expect(buttons()).toHaveLength(0);
  });

  it('has a field for the unit on request', async () => {
    expect(field('LineUnit0')).toBeNull();
    fixture.componentInstance.withUnit.set(true);
    await settle();

    expect(field('LineUnit0')).not.toBeNull();
  });
});
