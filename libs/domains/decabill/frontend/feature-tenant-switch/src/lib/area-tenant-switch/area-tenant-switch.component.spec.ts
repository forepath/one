import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { BehaviorSubject } from 'rxjs';

import { BillingTenantSwitchComponent } from '../tenant-switch/tenant-switch.component';

import { AreaTenantSwitchComponent } from './area-tenant-switch.component';

describe('AreaTenantSwitchComponent', () => {
  const globalViewsAllowed$ = new BehaviorSubject(true);
  const viewableTenants$ = new BehaviorSubject(['acme', 'beta']);
  let fixture: ComponentFixture<AreaTenantSwitchComponent>;
  let view: { viewTenantId$: BehaviorSubject<string | null>; setViewTenant: jest.Mock };
  const inner = (): BillingTenantSwitchComponent | undefined =>
    fixture.debugElement.query((element) => element.componentInstance instanceof BillingTenantSwitchComponent)
      ?.componentInstance;
  const choose = (id: string): void => inner()?.selectTenant.emit(id);

  beforeEach(() => {
    globalViewsAllowed$.next(true);
    viewableTenants$.next(['acme', 'beta']);
    view = { viewTenantId$: new BehaviorSubject<string | null>(null), setViewTenant: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: BillingCapabilitiesFacade, useValue: { globalViewsAllowed$, viewableTenants$ } },
        { provide: ENVIRONMENT, useValue: { billing: { tenantId: 'default' } } },
      ],
    });
    fixture = TestBed.createComponent(AreaTenantSwitchComponent);
    fixture.componentRef.setInput('view', view);
    fixture.detectChanges();
  });

  it('offers the own tenant first, then the others and all together', () => {
    expect(
      inner()
        ?.options()
        .map(({ id, label }) => `${id}: ${label}`),
    ).toEqual(['default: Default', 'acme: Acme', 'beta: Beta', 'all: All tenants']);
  });

  it('does not repeat the own tenant', () => {
    viewableTenants$.next(['acme', 'default']);
    fixture.detectChanges();

    expect(
      inner()
        ?.options()
        .map(({ id }) => id),
    ).toEqual(['acme', 'default', 'all']);
  });

  it('follows the area, and tells it the choice', () => {
    expect(inner()?.activeId()).toBe('default');

    choose('acme');
    expect(view.setViewTenant).toHaveBeenLastCalledWith('acme');

    view.viewTenantId$.next('acme');
    fixture.detectChanges();
    expect(inner()?.activeId()).toBe('acme');

    choose('default');
    expect(view.setViewTenant).toHaveBeenLastCalledWith(null);
  });

  it('only shows with the right, and an own right of the area wins', () => {
    fixture.componentRef.setInput('allowed', false);
    fixture.detectChanges();
    expect(inner()).toBeUndefined();

    globalViewsAllowed$.next(false);
    fixture.componentRef.setInput('allowed', true);
    fixture.detectChanges();
    expect(inner()).toBeDefined();

    fixture.componentRef.setInput('allowed', null);
    fixture.detectChanges();
    expect(inner()).toBeUndefined();
  });
});
