import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import {
  MetersFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  type ServiceTypeResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { ServiceTypesPageComponent } from './service-types-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const serviceType = (id: string, isActive = true): ServiceTypeResponse =>
  ({
    id,
    key: `st_${id}`,
    name: `Provider ${id}`,
    provider: 'hetzner',
    allowedProviders: ['hetzner'],
    configSchema: {},
    disallowStatutoryWithdrawal: false,
    isActive,
  }) as ServiceTypeResponse;

describe('ServiceTypesPageComponent (data list)', () => {
  let service: { listServiceTypes: jest.Mock; updateServiceType: jest.Mock; deleteServiceType: jest.Mock };
  let facade: Record<string, jest.Mock>;
  let component: ServiceTypesPageComponent;
  let notify: Record<'success' | 'error' | 'info' | 'warning' | 'result' | 'notify', jest.Mock>;
  let creating$: BehaviorSubject<boolean>;
  let deleting$: BehaviorSubject<boolean>;
  let mutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    creating$ = new BehaviorSubject(false);
    deleting$ = new BehaviorSubject(false);
    mutationError$ = new BehaviorSubject<string | null>(null);
    service = {
      listServiceTypes: jest.fn(() => of([serviceType('s1'), serviceType('s2'), serviceType('s3', false)])),
      updateServiceType: jest.fn(),
      deleteServiceType: jest.fn(),
    };
    facade = {
      getServiceTypes$: jest.fn(() => of([])),
      getProviderDetails$: jest.fn(() => of([{ id: 'hetzner', displayName: 'Hetzner Cloud' }])),
      getProviderDetailsLoading$: jest.fn(() => of(false)),
      getServiceTypesLoadingAny$: jest.fn(() => of(false)),
      getServiceTypesError$: jest.fn(() => of(null)),
      getServiceTypesMutationError$: jest.fn(() => mutationError$),
      getServiceTypesCreating$: jest.fn(() => creating$),
      getServiceTypesUpdating$: jest.fn(() => of(false)),
      getServiceTypesDeleting$: jest.fn(() => deleting$),
      loadServiceTypes: jest.fn(),
      loadProviderDetails: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ServiceTypesFacade, useValue: facade },
        { provide: ServiceTypesService, useValue: service },
        { provide: MetersFacade, useValue: { getMeters$: () => of([]), loadMeters: jest.fn() } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ServiceTypesPageComponent());
  });

  it('shows State + name + readable providers and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.columns[2].value?.(serviceType('s1'))).toBe('Hetzner Cloud');
  });

  it('builds the provider multi-select options: None first, then providers (DB-08 a)', () => {
    const providers = [
      { id: 'hetzner', displayName: 'Hetzner Cloud' },
      { id: 'digitalocean', displayName: 'DigitalOcean' },
    ] as never;
    const options = component.providerMultiOptions('create', providers);

    expect(options.map((option) => option.value)).toEqual([component.noneProviderValue, 'hetzner', 'digitalocean']);
    expect(options[0].label).toBe('None');
    expect(options[1]).toEqual(expect.objectContaining({ label: 'Hetzner Cloud', disabled: false }));
  });

  it('selecting a provider while None is selected keeps the provider; picking None clears them', () => {
    const providers = [{ id: 'hetzner', displayName: 'Hetzner Cloud' }] as never;

    component.onProvidersSelectionChange('create', [component.noneProviderValue, 'hetzner'], providers);
    expect(component.createSelectedProviders).toEqual(['hetzner']);
    expect(component.createForm.provider).toBe('hetzner');

    component.onProvidersSelectionChange('create', [component.noneProviderValue, 'hetzner'], providers);
    expect(component.createSelectedProviders).toEqual([component.noneProviderValue]);
    expect(component.createForm.allowedProviders).toEqual([]);
  });

  /** Runs the paging effect and its search debounce. */
  function settle(): void {
    TestBed.tick();
    tick(300);
    TestBed.tick();
  }

  it('loads one table page (pageSize + 1 rows) instead of every service type', fakeAsync(() => {
    settle();

    expect(service.listServiceTypes).toHaveBeenCalledTimes(1);
    expect(service.listServiceTypes).toHaveBeenCalledWith({
      search: undefined,
      limit: component.paging.pageSize() + 1,
      offset: 0,
    });
    expect(facade['loadServiceTypes']).not.toHaveBeenCalled();
    expect(component.serviceTypes().map((st) => st.id)).toEqual(['s1', 's2', 's3']);
    expect(component.serviceTypesHasNext()).toBe(false);
  }));

  it('shows pageSize rows with hasNext, sends search and offset to the API', fakeAsync(() => {
    service.listServiceTypes.mockReturnValue(of([serviceType('a'), serviceType('b'), serviceType('c')]));
    component.paging.pageSize.set(2);
    settle();

    expect(component.serviceTypes().map((st) => st.id)).toEqual(['a', 'b']);
    expect(component.serviceTypesHasNext()).toBe(true);

    component.paging.page.set(3);
    settle();
    expect(service.listServiceTypes).toHaveBeenLastCalledWith({ search: undefined, limit: 3, offset: 4 });

    component.paging.search.set(' hetz ');
    component.paging.page.set(1);
    settle();
    expect(service.listServiceTypes).toHaveBeenLastCalledWith({ search: 'hetz', limit: 3, offset: 0 });
  }));

  it('falls back to the previous page when the current one came back empty', fakeAsync(() => {
    component.paging.pageSize.set(2);
    component.paging.page.set(2);
    service.listServiceTypes.mockImplementation(({ offset }: { offset: number }) =>
      of(offset === 0 ? [serviceType('a'), serviceType('b')] : []),
    );
    settle();
    settle();

    expect(component.paging.page()).toBe(1);
    expect(component.serviceTypes().map((st) => st.id)).toEqual(['a', 'b']);
  }));

  it('shows a load error on the table', fakeAsync(() => {
    service.listServiceTypes.mockReturnValue(throwError(() => ({ error: { message: 'Boom' } })));
    settle();

    expect(component.serviceTypesError()).toBe('Boom');
    expect(component.serviceTypesLoading()).toBe(false);
  }));

  it('bulk Activate / Delete fan out per provider with per-item results (incl. denied)', async () => {
    const reload = jest.spyOn(component.paging, 'reload').mockImplementation(() => undefined);

    component.serviceTypes.set([serviceType('s1'), serviceType('s2'), serviceType('s3', false)]);
    service.updateServiceType.mockReturnValue(of({}));
    component.selected.set(['s1', 's3']);
    await component.setActiveSelected(true);
    expect(service.updateServiceType).toHaveBeenCalledTimes(1);
    expect(service.updateServiceType).toHaveBeenCalledWith('s3', { isActive: true });

    service.deleteServiceType.mockImplementation((id: string) =>
      id === 's2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.selected.set(['s1', 's2']);
    await component.deleteSelected();
    expect(service.deleteServiceType).toHaveBeenCalledTimes(2);
    expect(notify.result).toHaveBeenLastCalledWith(
      expect.objectContaining({ tone: 'warning', message: expect.stringContaining('1 not allowed') }),
    );
    // The current page is reloaded (not the whole list).
    expect(reload).toHaveBeenCalledTimes(2);
    expect(facade['loadServiceTypes']).not.toHaveBeenCalled();
  });

  it('toasts a failed delete (load errors stay in the table) and a successful create', () => {
    component.ngOnInit();

    deleting$.next(true);
    mutationError$.next('Provider is in use');
    deleting$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Provider is in use');

    mutationError$.next(null);
    creating$.next(true);
    creating$.next(false);
    expect(notify.success).toHaveBeenCalledWith('Service provider created.');
  });
  it('keeps meter changes local until Save, then sends detach / attach / update before the service type', () => {
    const attached = (meterId: string, extra: Record<string, unknown> = {}) => ({
      meterId,
      key: `meter_${meterId}`,
      name: `Meter ${meterId}`,
      aggregator: 'sum',
      defaultUnitPriceNet: 0.5,
      unitPriceNetOverride: null,
      effectiveUnitPriceNet: 0.5,
      defaultIncludedUsage: 0,
      includedUsageOverride: null,
      effectiveIncludedUsage: 0,
      isActive: true,
      required: false,
      ...extra,
    });
    const meterCalls = {
      listServiceTypeMeters: jest.fn(() => of([attached('m1'), attached('m2'), attached('m3', { required: true })])),
      attachServiceTypeMeter: jest.fn(() => of({})),
      updateServiceTypeMeter: jest.fn(() => of({})),
      detachServiceTypeMeter: jest.fn(() => of(undefined)),
    };

    Object.assign(service, meterCalls);
    facade['updateServiceType'] = jest.fn();
    component.openEditModal(serviceType('s1'));

    const first = component.editAttachedMeters[0];

    component.toggleMeterRow('edit', first);
    expect(component.isMeterRowOpen('edit', first)).toBe(true);
    component.setMeterEdit('edit', first, 'price', '0.9');
    component.removeMeterRow('edit', 1);
    // Required meters stay.
    component.removeMeterRow('edit', 1);
    component.openMeterDraft('edit');
    component.pickDraftMeter('edit', 'm4', [
      { id: 'm4', key: 'meter_m4', name: 'Meter m4', aggregator: 'sum', defaultUnitPriceNet: 1, isActive: true },
    ] as never);

    expect(component.editAttachedMeters.map((meter) => meter.meterId)).toEqual(['m1', 'm3', 'm4']);
    expect(meterCalls.attachServiceTypeMeter).not.toHaveBeenCalled();
    expect(meterCalls.updateServiceTypeMeter).not.toHaveBeenCalled();
    expect(meterCalls.detachServiceTypeMeter).not.toHaveBeenCalled();

    component.onSubmitEdit();

    expect(meterCalls.detachServiceTypeMeter).toHaveBeenCalledWith('s1', 'm2');
    expect(meterCalls.attachServiceTypeMeter).toHaveBeenCalledWith('s1', {
      meterId: 'm4',
      unitPriceNet: undefined,
      includedUsage: undefined,
      prices: undefined,
    });
    expect(meterCalls.updateServiceTypeMeter).toHaveBeenCalledWith('s1', 'm1', {
      unitPriceNet: 0.9,
      includedUsage: null,
      prices: undefined,
      customerCloudUnitPriceNet: null,
      customerCloudIncludedUsage: null,
      customerCloudPrices: undefined,
    });
    expect(facade['updateServiceType']).toHaveBeenCalledWith('s1', expect.objectContaining({ name: 'Provider s1' }));
    // Reloaded after the save: no pending changes, rows collapsed.
    expect(meterCalls.listServiceTypeMeters).toHaveBeenCalledTimes(2);
    expect(component.isMeterRowOpen('edit', component.editAttachedMeters[0])).toBe(false);
  });
});
