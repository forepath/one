import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { Subject } from 'rxjs';

import { ExchangeRateModalComponent } from '../../components/exchange-rate-modal/exchange-rate-modal.component';
import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';
import { createTestOverview, createTestRatesFacade, mockWindowWidth } from '../../testing/exchange-rates.testing';

import { ExchangeRatesPageComponent } from './exchange-rates-page.component';

describe('ExchangeRatesPageComponent', () => {
  beforeAll(mockWindowWidth);

  const live = new Subject<void>();
  const create = () => {
    const facade = createTestRatesFacade();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ExchangeRatesFacade, useValue: facade },
        { provide: LiveConnection, useValue: { watch: () => live } },
      ],
    });
    const fixture = TestBed.createComponent(ExchangeRatesPageComponent);

    fixture.detectChanges();

    return { facade, fixture, element: fixture.nativeElement as HTMLElement };
  };

  it('opens the form for a new rate', () => {
    const { facade, fixture, element } = create();
    const modal = fixture.debugElement.query(By.directive(ExchangeRateModalComponent))
      .componentInstance as ExchangeRateModalComponent;

    expect(facade.loadOverview).toHaveBeenCalledTimes(1);
    facade.overview.set(createTestOverview());
    fixture.detectChanges();
    expect(modal.open()).toBe(false);
    element.querySelector<HTMLElement>('[data-testid="exchange-rates-set"] button')?.click();
    fixture.detectChanges();
    expect(modal.open()).toBe(true);
  });

  it('loads in the background when rates have changed', () => {
    const { facade } = create();

    live.next();
    expect(facade.reload).toHaveBeenCalledTimes(1);
  });
});
