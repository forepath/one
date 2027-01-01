import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PublicPlanBuilderService } from '@forepath/decabill/frontend/data-access-portal';
import { LandingCurrencyService } from '@forepath/shared/frontend/feature-landingpage';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';
import { of, throwError } from 'rxjs';

import { SpirdeDomainsComponent } from './domains.component';

const entry = (ending: string, over: object = {}) => ({
  ending,
  planId: 'p1',
  currency: 'EUR',
  billingIntervalType: 'year',
  billingIntervalValue: 1,
  registration: { net: 5, gross: 5.95 },
  transfer: { net: 10, gross: 11.9 },
  renewal: { net: 10, gross: 11.9 },
  setupFee: null,
  ...over,
});

describe('SpirdeDomainsComponent', () => {
  function setup(listDomainEndings: jest.Mock) {
    const selected = signal<string | null>(null);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PublicPlanBuilderService, useValue: { listDomainEndings } },
        { provide: LandingCurrencyService, useValue: { selected } },
        {
          provide: ENVIRONMENT,
          useValue: {
            application: { productName: 'Spirde', production: false },
            socialPreview: { urls: { image: '' } },
            landing: { urls: { portal: 'https://portal.test' } },
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(SpirdeDomainsComponent);

    fixture.detectChanges();

    const section = (fixture.nativeElement as HTMLElement).querySelector('#endings') as HTMLElement;
    const rows = () =>
      [...section.querySelectorAll('tbody tr')].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());

    return { fixture, section, rows, selected };
  }

  it('shows the prices of each ending and links to its plan', () => {
    const { section, rows } = setup(
      jest.fn(() => of([entry('com', { setupFee: { net: 1, gross: 1.19 } }), entry('dev', { transfer: null })])),
    );

    expect(rows()[0]).toContain('.com €5.95 plus €1.19 once €11.90 plus €1.19 once €11.90 / year');
    expect(rows()[1]).toContain('.dev €5.95 Not available €11.90');
    expect(section.querySelector('tbody a')?.getAttribute('href')).toBe(
      'https://portal.test/orders/subscriptions?order=true&plan=p1',
    );
    expect(section.querySelector('input')).toBeNull();
  });

  it('finds endings by a part of them or by a whole name', () => {
    const names = ['app', 'co.uk', 'com', 'de', 'dev', 'info', 'io', 'net', 'org'];
    const { fixture, rows } = setup(jest.fn(() => of(names.map((name) => entry(name)))));
    const search = (term: string) => {
      fixture.componentInstance.search.set(term);
      fixture.detectChanges();

      return rows().map((row) => row?.split(' ')[0]);
    };

    expect(search('.de')).toEqual(['.de', '.dev']);
    expect(search('My-Company.co.uk')).toEqual(['.co.uk']);
    expect(search('nothing')).toEqual([]);
  });

  it('loads again in another currency and after a failure', () => {
    const list = jest.fn().mockReturnValueOnce(throwError(() => new Error('down')));
    const { fixture, section, rows, selected } = setup(list.mockReturnValue(of([entry('com')])));

    expect(section.textContent).toContain('The list could not be loaded.');

    fixture.componentInstance.retry();
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);

    selected.set('USD');
    fixture.detectChanges();
    expect(list).toHaveBeenLastCalledWith('USD');
  });
});
