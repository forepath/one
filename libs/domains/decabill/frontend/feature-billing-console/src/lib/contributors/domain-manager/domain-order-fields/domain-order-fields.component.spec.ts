import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import {
  CART_SECRET_PLACEHOLDER,
  CustomerCloudAccountsService,
  CustomerDnsAccountsService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import type { OrderPlanFieldsState } from '../../contributor-ui.types';
import { RegisteredDomainsService } from '../registered-domains.service';

import { DomainOrderFieldsComponent } from './domain-order-fields.component';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../../../billing-country-options', () => ({ BILLING_COUNTRY_OPTIONS: [] }));

const capabilities = { register: true, transferIn: true, privacy: true };

describe('DomainOrderFieldsComponent', () => {
  let service: Record<string, jest.Mock>;
  let states: OrderPlanFieldsState[];
  const dialogToggled = jest.fn();
  const createEmbeddedView = jest.fn(() => ({ destroy: jest.fn() }));
  const state = () => {
    TestBed.tick();

    return states[states.length - 1];
  };

  function create(plan: object = {}, accounts: object[] = [], config: Record<string, unknown> | null = null) {
    states = [];
    dialogToggled.mockClear();
    createEmbeddedView.mockClear();
    service = {
      contacts: jest.fn(() => of([{ id: 'c1', userId: 'u1', label: 'Demo', extra: {} }])),
      tlds: jest.fn(() => of([{ tld: 'com', registrars: [{ id: 'opensrs', capabilities, contactFields: [] }] }])),
      check: jest.fn(() =>
        of([
          { name: 'taken.com', availability: 'taken' },
          { name: 'free.com', availability: 'available', registrar: { id: 'opensrs' } },
        ]),
      ),
      connectable: jest.fn(() => of([{ name: 'mine.com' }])),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DomainOrderFieldsComponent],
      providers: [
        { provide: RegisteredDomainsService, useValue: service },
        { provide: CustomerCloudAccountsService, useValue: { choices: () => of(accounts) } },
        { provide: CustomerDnsAccountsService, useValue: { list: () => of({ items: [] }) } },
      ],
    });
    // The template needs the whole form library; only the class is tested here.
    TestBed.overrideComponent(DomainOrderFieldsComponent, {
      set: { template: '<ng-template #contactDialog></ng-template>', templateUrl: undefined, imports: [] },
    });

    const fixture = TestBed.createComponent(DomainOrderFieldsComponent);

    fixture.componentRef.setInput('context', {
      plan: { id: 'p1', serviceTypeId: 't1', ...plan },
      config,
      dialogHost: { createEmbeddedView },
      dialogToggled,
      changed: (next: OrderPlanFieldsState) => states.push(next),
    });
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('picks the first free domain of a search and reports the order', () => {
    const component = create();

    expect(component.actions()).toEqual(['register', 'transfer']);
    expect(state()).toEqual(expect.objectContaining({ valid: false, pricingConfig: null }));
    component.query.set('free');
    component.check();
    expect(service['check']).toHaveBeenCalledWith('p1', ['free.com'], undefined);
    expect(state().valid).toBe(true);
    expect(state().requestedConfig).toEqual(
      expect.objectContaining({ domain: 'free.com', domainAction: 'register', domainOwnerContactId: 'c1' }),
    );
    expect(state().pricingConfig).toEqual({ domain: 'free.com', domainAction: 'register' });
    expect(state().summary[0].value).toBe('free.com');
  });

  it('needs the code for a transfer and forgets the domain when the kind changes', () => {
    const component = create();

    component.query.set('taken.com');
    component.chooseAction('transfer');
    component.check();
    expect(component.form().name).toBe('taken.com');
    expect(state().valid).toBe(false);
    component.set({ authCode: 'x' });
    expect(state().valid).toBe(true);
    component.chooseAction('register');
    expect(state().valid).toBe(false);
  });

  it('connects domains only from an own account, which a plan can require', () => {
    expect(create({ customerCloudAccountMode: 'required' }).accountMissing()).toBe(true);

    const component = create({ customerCloudAccountMode: 'required' }, [{ id: 'a1', providerId: 'opensrs' }]);

    expect(component.form().accountId).toBe('a1');
    expect(component.actions()).toContain('connect');
    component.chooseAction('connect');
    expect(component.connectable()).toEqual([{ name: 'mine.com' }]);
    component.set({ name: 'mine.com', owner: '' });
    expect(state().valid).toBe(true);
  });

  it('keeps an edited line complete, with its masked transfer code', () => {
    create({}, [], {
      domain: 'taken.com',
      domainAction: 'transfer',
      domainOwnerContactId: 'c1',
      domainAuthCode: CART_SECRET_PLACEHOLDER,
    });

    expect(state().valid).toBe(true);
    expect(state().requestedConfig['domainAuthCode']).toBe(CART_SECRET_PLACEHOLDER);
  });

  it('opens the contact dialog next to the wizard and uses the saved contact', () => {
    jest.useFakeTimers();

    const component = create();

    component.openContact('owner', null);
    expect(dialogToggled).toHaveBeenCalledWith(true);
    expect(component.contactOpen()).toBe(false);
    jest.runAllTimers();
    expect(component.contactOpen()).toBe(true);
    component.onContactSaved({ id: 'c2', label: 'New', extra: {} } as never);
    component.onContactOpenChange(false);
    expect(dialogToggled).toHaveBeenLastCalledWith(false);
    expect(createEmbeddedView).toHaveBeenCalledTimes(1);
    expect(component.form().owner).toBe('c2');
    jest.useRealTimers();
  });
});
