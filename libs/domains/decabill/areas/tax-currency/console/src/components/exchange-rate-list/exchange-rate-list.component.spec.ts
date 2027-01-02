import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { FpcDataTableComponent } from '@forepath/shared/frontend/ui-components';

import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';
import { createTestOverview, createTestRate, createTestRatesFacade } from '../../testing/exchange-rates.testing';

import { ExchangeRateListComponent } from './exchange-rate-list.component';

describe('ExchangeRateListComponent', () => {
  const create = () => {
    const facade = createTestRatesFacade();

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ExchangeRatesFacade, useValue: facade }],
    });
    const fixture = TestBed.createComponent(ExchangeRateListComponent);

    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    return {
      facade,
      fixture,
      element,
      button: (id: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"] button`),
      table: fixture.debugElement.query(By.directive(FpcDataTableComponent)).componentInstance as FpcDataTableComponent<
        ReturnType<typeof createTestRate>
      >,
    };
  };

  it('loads the first page and shows the rates', () => {
    const { facade, fixture, element } = create();

    expect(facade.loadRates).toHaveBeenCalledWith({
      currency: undefined,
      from: undefined,
      to: undefined,
      limit: 25,
      offset: 0,
    });
    facade.rates.set([createTestRate(), createTestRate({ id: 'r2', currency: 'CHF', source: 'manual' })]);
    facade.total.set(2);
    fixture.detectChanges();
    expect(element.textContent).toMatch(/USD[^]*ECB[^]*CHF[^]*Manual/);
  });

  it('asks the server with the filters', () => {
    const { facade, fixture } = create();

    fixture.componentInstance['paging'].query.patch({ currency: 'usd', from: '2026-12-01' });
    fixture.detectChanges();
    expect(facade.loadRates).toHaveBeenLastCalledWith(
      expect.objectContaining({ currency: 'USD', from: '2026-12-01', offset: 0 }),
    );
    expect(fixture.componentInstance['paging'].query.activeCount()).toBe(2);
  });

  it('lets only tenants change rates that may do so', () => {
    const { facade, fixture, button } = create();
    const added = jest.fn();

    fixture.componentInstance.added.subscribe(added);
    facade.overview.set(createTestOverview({ canEdit: false }));
    fixture.detectChanges();
    expect(button('exchange-rates-set')).toBeNull();
    expect(button('exchange-rates-fetch')).toBeNull();

    facade.overview.set(createTestOverview());
    fixture.detectChanges();
    button('exchange-rates-set')?.click();
    button('exchange-rates-fetch')?.click();
    expect(added).toHaveBeenCalledTimes(1);
    expect(facade.fetchEcbRates).toHaveBeenCalledTimes(1);

    facade.isFetching.set(true);
    fixture.detectChanges();
    expect(button('exchange-rates-set')?.disabled).toBe(true);
    expect(button('exchange-rates-fetch')?.disabled).toBe(true);
  });

  it('refreshes the overview with the list, and copies the ID of a rate', () => {
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.assign(navigator, { clipboard: { writeText } });
    const { facade, fixture, table } = create();

    facade.loadRates.mockClear();
    table.refresh.emit();
    fixture.detectChanges();
    expect(facade.loadOverview).toHaveBeenCalledTimes(1);
    expect(facade.loadRates).toHaveBeenCalledTimes(1);

    fixture.componentInstance['runAction'](createTestRate(), 'copy-id');
    expect(writeText).toHaveBeenCalledWith('r1');
  });
});
