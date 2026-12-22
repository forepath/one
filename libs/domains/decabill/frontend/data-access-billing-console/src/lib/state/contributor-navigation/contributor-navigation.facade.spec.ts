import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import { clearContributorNavigation, loadContributorNavigation } from './contributor-navigation.actions';
import { ContributorNavigationFacade } from './contributor-navigation.facade';

describe('ContributorNavigationFacade', () => {
  const store = { dispatch: jest.fn(), select: jest.fn().mockReturnValue(of(true)) };
  let facade: ContributorNavigationFacade;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({ providers: [ContributorNavigationFacade, { provide: Store, useValue: store }] });
    facade = TestBed.inject(ContributorNavigationFacade);
  });

  it('dispatches load and clear', () => {
    facade.load();
    facade.clear();

    expect(store.dispatch).toHaveBeenNthCalledWith(1, loadContributorNavigation());
    expect(store.dispatch).toHaveBeenNthCalledWith(2, clearContributorNavigation());
  });

  it('selects entry presence per area', (done) => {
    facade.hasEntry$('customer', 'networks').subscribe((value) => {
      expect(value).toBe(true);
      done();
    });
  });
});
