import { TestBed } from '@angular/core/testing';
import {
  type OrderPlanFieldsState,
  STORED_SECRET_PLACEHOLDER,
} from '@forepath/decabill/frontend/util-contributor-host';
import { NEVER, of } from 'rxjs';

import { CONTACT, findByTestId, provideDomainManagerTesting, TLD } from '../../testing/domain-manager.testing';

import { DomainOrderFieldsComponent } from './domain-order-fields.component';

describe('DomainOrderFieldsComponent', () => {
  let orders: Record<string, jest.Mock>;
  let states: OrderPlanFieldsState[];
  const dialogToggled = jest.fn();
  const createEmbeddedView = jest.fn(() => ({ destroy: jest.fn() }));
  const state = (): OrderPlanFieldsState => {
    TestBed.tick();

    return states[states.length - 1];
  };

  function create(plan: object = {}, accounts: object[] = [], config: Record<string, unknown> | null = null) {
    states = [];
    jest.clearAllMocks();
    orders = {
      getChoices: jest.fn(() => of({ contacts: [CONTACT], tlds: [TLD], accounts, dnsAccounts: [] })),
      check: jest.fn(() =>
        of([
          { name: 'taken.com', displayName: 'taken.com', availability: 'taken' },
          { name: 'free.com', displayName: 'free.com', availability: 'available', registrar: { id: 'opensrs' } },
        ]),
      ),
      listConnectable: jest.fn(() => of([{ name: 'mine.com' }])),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DomainOrderFieldsComponent],
      providers: provideDomainManagerTesting({ orders }),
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

    return { component: fixture.componentInstance, fixture };
  }

  it('picks the first free domain of a search and reports the order', () => {
    const { component } = create();

    expect(component.actions()).toEqual(['register', 'transfer']);
    expect(state()).toEqual(expect.objectContaining({ valid: false, pricingConfig: null }));
    component.query.set('free');
    component.check();
    expect(orders['check']).toHaveBeenCalledWith('p1', ['free.com'], null);
    expect(state().valid).toBe(true);
    expect(state().requestedConfig).toEqual(
      expect.objectContaining({ domain: 'free.com', domainAction: 'register', domainOwnerContactId: 'c1' }),
    );
    expect(state().pricingConfig).toEqual({ domain: 'free.com', domainAction: 'register' });
    expect(state().summary[0].value).toBe('free.com');
  });

  it('needs the code for a transfer and forgets the domain when the kind changes', () => {
    const { component } = create();

    component.query.set('taken.com');
    component.chooseAction('transfer');
    component.check();
    expect(component.form().name).toBe('taken.com');
    expect(state().valid).toBe(false);
    component.set({ authCode: 'x' });
    expect(state().valid).toBe(true);
    component.chooseAction('register');
    expect(state().valid).toBe(false);
    expect(component.results()).toEqual([]);
  });

  it('can check again after the kind changed during a check', () => {
    const { component } = create();

    orders['check'].mockReturnValue(NEVER);
    component.query.set('free');
    component.check();
    component.check();
    expect(component.checking()).toBe(true);
    expect(orders['check']).toHaveBeenCalledTimes(1);
    component.chooseAction('transfer');
    expect(component.checking()).toBe(false);
  });

  it('connects domains only from an own account, which a plan can require', () => {
    const missing = create({ customerCloudAccountMode: 'required' });

    expect(missing.component.accountMissing()).toBe(true);
    missing.fixture.detectChanges();
    expect(findByTestId(missing.fixture, 'domain-order-account-missing')).not.toBeNull();

    const { component } = create({ customerCloudAccountMode: 'required' }, [{ id: 'a1', providerId: 'opensrs' }]);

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
      domainAuthCode: STORED_SECRET_PLACEHOLDER,
    });

    expect(state().valid).toBe(true);
    expect(state().requestedConfig['domainAuthCode']).toBe(STORED_SECRET_PLACEHOLDER);
  });

  it('opens the contact dialog next to the wizard and uses the saved contact', () => {
    jest.useFakeTimers();

    const { component } = create();

    component.openContact({ role: 'owner', contact: null });
    expect(dialogToggled).toHaveBeenCalledWith(true);
    expect(component.contactOpen()).toBe(false);
    jest.runOnlyPendingTimers();
    expect(component.contactOpen()).toBe(true);
    component.onContactSaved({ ...CONTACT, id: 'c2', label: 'New' });
    component.onContactOpenChange(false);
    expect(dialogToggled).toHaveBeenLastCalledWith(false);
    expect(createEmbeddedView).toHaveBeenCalledTimes(1);
    expect(component.form().owner).toBe('c2');
    expect(component.contacts().map(({ id }) => id)).toEqual(['c1', 'c2']);
    jest.useRealTimers();
  });
});
