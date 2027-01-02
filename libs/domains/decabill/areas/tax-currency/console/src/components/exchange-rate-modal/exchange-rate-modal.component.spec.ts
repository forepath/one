import { TestBed } from '@angular/core/testing';
import { localDay } from '@forepath/shared/shared/util-iso-dates';

import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';
import { createTestRatesFacade } from '../../testing/exchange-rates.testing';

import { ExchangeRateModalComponent } from './exchange-rate-modal.component';

describe('ExchangeRateModalComponent', () => {
  const create = () => {
    const facade = createTestRatesFacade();

    TestBed.configureTestingModule({ providers: [{ provide: ExchangeRatesFacade, useValue: facade }] });
    const fixture = TestBed.createComponent(ExchangeRateModalComponent);

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { facade, fixture, modal: fixture.componentInstance };
  };

  it('starts with an empty form for today', () => {
    const { facade, fixture, modal } = create();

    expect(facade.openForm).toHaveBeenCalledTimes(1);
    expect(modal['rateDate']()).toBe(localDay());

    modal['rate'].set(2);
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(modal['rate']()).toBeNull();
  });

  it('saves only a complete rate', () => {
    const { facade, modal } = create();

    modal['save']();
    expect(facade.setRate).not.toHaveBeenCalled();

    modal['currency'].set('usd');
    modal['rateDate'].set('2026-12-01');
    modal['rate'].set('1.05');
    modal['save']();
    expect(facade.setRate).toHaveBeenCalledWith({ currency: 'USD', rateDate: '2026-12-01', rate: 1.05 });

    facade.isSaving.set(true);
    modal['save']();
    expect(facade.setRate).toHaveBeenCalledTimes(1);
  });

  it('closes when the rate is saved, and stays open with the reason when it is not', () => {
    const { facade, fixture, modal } = create();
    const answer = (error: string | null) => {
      facade.isSaving.set(true);
      fixture.detectChanges();
      facade.saveError.set(error);
      facade.isSaving.set(false);
      fixture.detectChanges();
    };

    answer('Rate exists');
    expect(modal.open()).toBe(true);
    expect(document.body.textContent).toContain('Rate exists');

    answer(null);
    expect(modal.open()).toBe(false);
  });
});
