import { TestBed } from '@angular/core/testing';
import { ServicePlansService, ShopService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { PlanGoodsListComponent } from './plan-goods-list.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

describe('PlanGoodsListComponent', () => {
  it('lists the goods flat with mode, quantity and stock, without a price', () => {
    TestBed.configureTestingModule({
      imports: [PlanGoodsListComponent],
      providers: [
        { provide: ShopService, useValue: { getArticleImage: jest.fn(() => of(new Blob(['png']))) } },
        { provide: ServicePlansService, useValue: { planImageContent: jest.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(PlanGoodsListComponent);

    fixture.componentRef.setInput('articles', [
      {
        mode: 'once',
        quantity: 1,
        article: {
          id: 'a1',
          title: 'Ship Lamp',
          unit: 'piece',
          priceNet: 40,
          currency: 'EUR',
          stockStatus: 'in_stock',
          images: [{ id: 'img-1', altText: null, contentType: 'image/png' }],
        },
      },
    ]);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const rows = element.querySelectorAll('[data-testid="plan-goods-row"]');

    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Ship Lamp');
    expect(rows[0].textContent).not.toContain('40');
    expect(element.querySelectorAll('fpc-badge')).toHaveLength(3);
    expect(element.querySelector('.card')).toBeNull();
  });
});
