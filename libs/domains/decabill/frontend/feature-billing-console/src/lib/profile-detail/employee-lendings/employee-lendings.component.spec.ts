import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AdminInventoryService, InventoryFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { of } from 'rxjs';

import { EmployeeLendingsComponent } from './employee-lendings.component';

jest.mock('@forepath/shared/frontend/util-download', () => ({ saveFile: jest.fn() }));
jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../../billing-country-default').withOptionalCountry,
}));

describe('EmployeeLendingsComponent', () => {
  const lending = { id: 'l1', status: 'open', article: { id: 'a1', name: 'Laptop' } };
  const service = {
    listLendings: jest.fn(() => of({ items: [], total: 0 })),
    listMovements: jest.fn(),
    downloadMovementPdf: jest.fn(() => of(new Blob(['x']))),
  };
  const facade = { mutating$: of(false), mutationError$: of(null), clearError: jest.fn() };
  let component: EmployeeLendingsComponent;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminInventoryService, useValue: service },
        { provide: InventoryFacade, useValue: facade },
      ],
    });
    const fixture = TestBed.createComponent(EmployeeLendingsComponent);

    fixture.componentRef.setInput('borrowerUserId', 'u1');
    component = fixture.componentInstance;
  });

  it('lists what the employee borrowed', () => {
    component.load({ limit: 25, offset: 0 }).subscribe();

    expect(service.listLendings).toHaveBeenCalledWith({ limit: 25, offset: 0, borrowerUserId: 'u1' });
  });

  it('only takes back what is still borrowed', () => {
    component.onRowAction({ ...lending, status: 'returned' } as never, 'return');
    expect(component.returnLending()).toBeNull();

    component.onRowAction(lending as never, 'return');
    expect(component.returnLending()).toBe(lending);
    expect(component.rowMenu({ ...lending, status: 'returned' } as never)[0]).toMatchObject({ disabled: true });
  });

  it('lends an article after it was picked', () => {
    component.openNewLending();
    component.continueNewLending();
    expect(component.lendArticle()).toBeNull();

    component.pickedArticle.set({ id: 'a1', articleNumber: 'ART-1', name: 'Laptop', unit: 'pcs' } as never);
    component.continueNewLending();
    expect(component.lendArticle()).toMatchObject({ id: 'a1', name: 'Laptop' });
    expect(component.pickArticleOpen()).toBe(false);
  });

  it('downloads all documents of a lending, and opens its article', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    service.listMovements.mockReturnValue(
      of({
        items: [
          { id: 'm1', documentNumber: 'LEN-1' },
          { id: 'm2', documentNumber: 'RET-1' },
        ],
      }),
    );
    component.onRowAction(lending as never, 'pdf');
    component.onRowAction(lending as never, 'article');

    expect((saveFile as jest.Mock).mock.calls.map(([, name]) => name)).toEqual(['LEN-1.pdf', 'RET-1.pdf']);
    expect(navigate).toHaveBeenCalledWith(['/administration/inventory/articles', 'a1']);
  });
});
