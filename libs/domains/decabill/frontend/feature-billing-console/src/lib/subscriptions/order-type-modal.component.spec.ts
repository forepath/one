import { TestBed } from '@angular/core/testing';

import { OrderTypeModalComponent } from './order-type-modal.component';

describe('OrderTypeModalComponent', () => {
  function create(goodsAvailable: boolean) {
    const fixture = TestBed.createComponent(OrderTypeModalComponent);
    const component = fixture.componentInstance;
    const chosen: string[] = [];

    fixture.componentRef.setInput('goodsAvailable', goodsAvailable);
    component.open.set(true);
    component.services.subscribe(() => chosen.push('services'));
    component.goods.subscribe(() => chosen.push('goods'));
    component.deliveryAddresses.subscribe(() => chosen.push('deliveryAddresses'));
    fixture.detectChanges();

    return { fixture, component, chosen };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [OrderTypeModalComponent] });
  });

  it('closes and reports the chosen order type', () => {
    const { component, chosen } = create(true);

    component.choose('goods');

    expect(component.open()).toBe(false);
    expect(chosen).toEqual(['goods']);

    component.open.set(true);
    component.choose('services');

    expect(chosen).toEqual(['goods', 'services']);
  });

  it('keeps goods disabled without a delivery address and offers to manage the addresses', () => {
    const { fixture, component, chosen } = create(false);
    const goods = fixture.nativeElement.querySelector('[data-testid="order-type-goods"]') as HTMLElement;

    expect(goods.getAttribute('aria-disabled')).toBe('true');

    goods.click();

    expect(component.open()).toBe(true);
    expect(chosen).toEqual([]);

    component.manageAddresses();

    expect(component.open()).toBe(false);
    expect(chosen).toEqual(['deliveryAddresses']);
  });
});
