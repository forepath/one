import { TestBed } from '@angular/core/testing';
import { CartFacade, ShopFacade, type ShopArticle } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, Subject } from 'rxjs';

import { ArticleOrderModalComponent } from './article-order-modal.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

const article = {
  id: 'a1',
  title: 'Router',
  unit: 'piece',
  currency: 'EUR',
  priceNet: 50,
  stockStatus: 'in_stock',
  maxQuantityPerOrder: 5,
  images: [],
} as unknown as ShopArticle;

describe('ArticleOrderModalComponent', () => {
  let addItemResult$: Subject<{ error: string | null }>;
  let cartFacade: Record<string, unknown>;
  let component: ArticleOrderModalComponent;

  beforeEach(() => {
    addItemResult$ = new Subject();
    cartFacade = {
      items$: of([
        {
          id: 'i1',
          kind: 'article',
          article: { articleId: 'a1', quantity: 3 },
        },
      ]),
      addItemResult$,
      addArticle: jest.fn(),
      open: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: CartFacade, useValue: cartFacade },
        {
          provide: ShopFacade,
          useValue: {
            articles$: of([article]),
            articlesTotal$: of(1),
            articlesLoading$: of(false),
            articlesError$: of(null),
            loadArticles: jest.fn(),
          },
        },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ArticleOrderModalComponent());
    component.open.set(true);
    component.openArticle(article);
  });

  it('counts the quantity already in the cart against the per-order maximum', () => {
    expect(component.cartQuantity(article)).toBe(3);
    component.detailQuantity.set('3');
    expect(component.detailQuantityError()).toContain('At most');
    component.detailQuantity.set('2');
    expect(component.detailQuantityError()).toBeNull();
  });

  it('adds the article to the persisted cart, then closes and opens the cart sidebar', () => {
    component.detailQuantity.set('2');
    component.addSelectedToCart();

    expect(cartFacade['addArticle']).toHaveBeenCalledWith('a1', 2);
    expect(component.adding()).toBe(true);

    addItemResult$.next({ error: null });

    expect(component.open()).toBe(false);
    expect(cartFacade['open']).toHaveBeenCalled();
  });

  it('keeps the dialog open with the error when the line is rejected', () => {
    component.addSelectedToCart();
    addItemResult$.next({ error: 'Not orderable' });

    expect(component.open()).toBe(true);
    expect(component.addError()).toBe('Not orderable');
    expect(cartFacade['open']).not.toHaveBeenCalled();
  });
});
