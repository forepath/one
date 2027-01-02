import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  AdminCatalogPricesService,
  AdminInventoryService,
  InventoryFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, of } from 'rxjs';

import { SupplierArticlesComponent } from './supplier-articles.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../../billing-country-default').withOptionalCountry,
}));

describe('SupplierArticlesComponent', () => {
  const article = { id: 'a1', articleNumber: 'ART-1', name: 'Cable' } as never;
  const service = { listArticles: jest.fn(() => of({ items: [], total: 0 })) };
  let mutating: BehaviorSubject<boolean>;
  let error: BehaviorSubject<string | null>;
  let facade: { mutate: jest.Mock; clearError: jest.Mock };
  let component: SupplierArticlesComponent;

  beforeEach(() => {
    mutating = new BehaviorSubject(false);
    error = new BehaviorSubject<string | null>(null);
    facade = { mutate: jest.fn(), clearError: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminInventoryService, useValue: service },
        { provide: AdminCatalogPricesService, useValue: {} },
        { provide: InventoryFacade, useValue: { ...facade, mutating$: mutating, mutationError$: error } },
      ],
    });
    const fixture = TestBed.createComponent(SupplierArticlesComponent);

    fixture.componentRef.setInput('supplierId', 's1');
    component = fixture.componentInstance;
  });

  it('lists the articles of the supplier and opens one', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    component.load({ limit: 25, offset: 0 }).subscribe();
    component.onRowAction(article, 'open');

    expect(service.listArticles).toHaveBeenCalledWith({ limit: 25, offset: 0, supplierId: 's1' });
    expect(navigate).toHaveBeenCalledWith('/administration/inventory/articles/a1');
  });

  it('edits an article, and starts empty for a new one', () => {
    component.onRowAction(article, 'edit');
    expect([component.editArticle(), component.formOpen()]).toEqual([article, true]);

    component.openCreate();
    expect(component.editArticle()).toBeNull();
  });

  it('closes the question only after the article is deleted', () => {
    component.onRowAction(article, 'delete');
    expect(component.deleteTarget()).toBe(article);

    component.runDelete();
    expect(facade.mutate).toHaveBeenCalledWith({ kind: 'deleteArticle', id: 'a1' });

    mutating.next(true);
    error.next('In use');
    mutating.next(false);
    expect(component.deleteTarget()).toBe(article);

    mutating.next(true);
    error.next(null);
    mutating.next(false);
    expect(component.deleteTarget()).toBeNull();
  });
});
