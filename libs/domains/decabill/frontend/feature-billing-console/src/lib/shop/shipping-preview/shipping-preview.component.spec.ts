import { TestBed } from '@angular/core/testing';
import { ShopService, type ShippingPreview } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { ShippingPreviewComponent } from './shipping-preview.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => (code === 'DE' ? 'Germany' : code),
}));

describe('ShippingPreviewComponent', () => {
  const preview = (partial: Partial<ShippingPreview>): ShippingPreview => ({
    status: 'charged',
    net: 4.95,
    currency: 'EUR',
    country: 'DE',
    zoneName: 'Germany',
    freeFromNet: 50,
    fromNet: 4.95,
    missingForFreeNet: 15,
    includesCart: true,
    ...partial,
  });
  const shopService = { getShippingPreview: jest.fn() };

  function create(inputs: Record<string, unknown>, result: ShippingPreview) {
    shopService.getShippingPreview.mockReturnValue(of(result));
    TestBed.configureTestingModule({
      imports: [ShippingPreviewComponent],
      providers: [{ provide: ShopService, useValue: shopService }],
    });
    const fixture = TestBed.createComponent(ShippingPreviewComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => jest.useRealTimers());

  it('quotes an article with the cart and tells what is missing for free shipping', () => {
    const fixture = create({ articleId: 'a1', quantity: '2' }, preview({}));

    jest.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(shopService.getShippingPreview).toHaveBeenCalledWith({ articleId: 'a1', quantity: 2 });
    expect(fixture.componentInstance.text()).toContain('Shipping to Germany, together with your cart');
    expect(fixture.componentInstance.text()).toContain('more');
  });

  it('describes the zone terms in the catalog and hides without shipping costs', () => {
    const terms = create({ mode: 'terms' }, preview({}));

    jest.advanceTimersByTime(300);
    expect(terms.componentInstance.text()).toContain('from');
    expect(terms.componentInstance.text()).toContain('free from');

    terms.componentInstance.preview.set(preview({ status: 'not_configured' }));
    expect(terms.componentInstance.text()).toBeNull();
  });

  it('flags goods that cannot be shipped', () => {
    const fixture = create({ planId: 'p1' }, preview({ status: 'unavailable', reason: 'country', country: 'US' }));
    const blocked: boolean[] = [];

    fixture.componentInstance.unavailableChange.subscribe((value) => blocked.push(value));
    jest.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(fixture.componentInstance.text()).toContain('do not ship goods to US');
    expect(blocked.at(-1)).toBe(true);
  });
});
