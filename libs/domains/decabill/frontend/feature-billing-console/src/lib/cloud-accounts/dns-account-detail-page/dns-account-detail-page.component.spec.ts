import '@angular/localize/init';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { CustomerDnsAccountsService } from '@forepath/decabill/frontend/data-access-billing-console';
import type { DnsAccountSectionAccount } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';
import { of } from 'rxjs';

import { DNS_ACCOUNT_SECTIONS } from '../../contributors/contributor-ui.types';

import { DnsAccountDetailPageComponent } from './dns-account-detail-page.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

@Component({
  selector: 'framework-test-section',
  template: `<button type="button" (click)="changed()()">{{ account()?.id }}</button>`,
})
class SectionComponent {
  readonly account = input.required<DnsAccountSectionAccount | null>();
  readonly changed = input.required<() => void>();
}

describe('DnsAccountDetailPageComponent', () => {
  it('shows the sections of the contributors in the tab "Domains" and loads the account again after a change', async () => {
    const service = {
      get: jest.fn(() => of({ id: 'acc', name: 'Mine', status: 'valid', isActive: true, domainCount: 1 })),
      options: jest.fn(() => of({ providers: [] })),
    };
    const load = jest.fn(async () => SectionComponent);

    TestBed.configureTestingModule({
      imports: [DnsAccountDetailPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'acc' })) } },
        { provide: CustomerDnsAccountsService, useValue: service },
        { provide: NotifyService, useValue: {} },
        { provide: ContributorInjectorsService, useValue: { load: async () => undefined } },
        { provide: DNS_ACCOUNT_SECTIONS, useValue: [{ ui: { key: 'x' }, load }] },
      ],
    });
    const fixture = TestBed.createComponent(DnsAccountDetailPageComponent);

    fixture.detectChanges();
    expect(load).not.toHaveBeenCalled();

    fixture.componentInstance.onTabChange('domains');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const section = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="dns-account-domains"] button',
    );

    expect(section?.textContent).toBe('acc');
    section?.click();
    expect(service.get).toHaveBeenCalledTimes(2);
  });
});
