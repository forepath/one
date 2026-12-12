import { TestBed } from '@angular/core/testing';
import {
  AddonsFacade,
  AdminBillingService,
  CloudInitConfigsFacade,
  CONTAINER_MANAGER_ADDON_KEY,
  MetersFacade,
  ServicePlansFacade,
  ServicePlansService,
  ServiceTypesFacade,
  ServiceTypesService,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { ServicePlansPageComponent } from './service-plans-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

/** Facade stub: every `get…$()` streams an empty list, every other method is a spy. */
function facadeStub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return new Proxy(overrides, {
    get: (target, key: string) => {
      if (!(key in target)) target[key] = key.endsWith('$') ? jest.fn(() => of([])) : jest.fn(() => of([]));

      return target[key];
    },
  });
}

const plan = (id: string, isActive = true): ServicePlanResponse =>
  ({
    id,
    name: `Plan ${id}`,
    serviceTypeId: 'st1',
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    basePrice: 10,
    isActive,
  }) as unknown as ServicePlanResponse;

describe('ServicePlansPageComponent (data list)', () => {
  let service: { updateServicePlan: jest.Mock; deleteServicePlan: jest.Mock };
  let plansFacade: Record<string, unknown>;
  let component: ServicePlansPageComponent;

  beforeEach(() => {
    service = { updateServicePlan: jest.fn(), deleteServicePlan: jest.fn() };
    plansFacade = facadeStub({
      getServicePlans$: jest.fn(() => of([plan('p1'), plan('p2'), plan('p3', false)])),
      getServicePlansLoading$: jest.fn(() => of(false)),
      getServicePlansError$: jest.fn(() => of(null)),
      loadServicePlans: jest.fn(),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: ServicePlansFacade, useValue: plansFacade },
        {
          provide: ServiceTypesFacade,
          useValue: facadeStub({ getServiceTypes$: jest.fn(() => of([{ id: 'st1', name: 'Docker host' }])) }),
        },
        { provide: CloudInitConfigsFacade, useValue: facadeStub() },
        {
          provide: AddonsFacade,
          useValue: facadeStub({
            getActiveAddons$: jest.fn(() => of([{ id: 'cm1', key: CONTAINER_MANAGER_ADDON_KEY, name: 'CM' }])),
          }),
        },
        { provide: MetersFacade, useValue: facadeStub() },
        { provide: ServicePlansService, useValue: service },
        { provide: ServiceTypesService, useValue: facadeStub() },
        { provide: AdminBillingService, useValue: facadeStub() },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ServicePlansPageComponent());
  });

  it('shows State + plan name + readable service provider and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.columns[2].value?.(plan('p1'))).toBe('Docker host');
  });

  it('builds server-type multi-select options with the provider as hint when several providers apply (DB-08 a)', () => {
    component.currentServerTypes = [{ id: 'cx11' }, { id: 's-1' }] as never;
    component.currentServerTypeGroups = [
      { providerId: 'hetzner', label: 'Hetzner', types: [{ id: 'cx11' }] },
      { providerId: 'do', label: 'DigitalOcean', types: [{ id: 's-1' }] },
    ] as never;

    expect(component.serverTypeMultiOptions().map((option) => [option.value, option.hint])).toEqual([
      ['cx11', 'Hetzner'],
      ['s-1', 'DigitalOcean'],
    ]);

    component.currentServerTypeGroups = [];
    expect(component.serverTypeMultiOptions().map((option) => option.hint)).toEqual([undefined, undefined]);
  });

  it('bulk Deactivate / Delete fan out per plan with per-item results (incl. denied)', async () => {
    service.updateServicePlan.mockReturnValue(of({}));
    component.selected.set(['p1', 'p3']);
    await component.setActiveSelected(false);
    expect(service.updateServicePlan).toHaveBeenCalledTimes(1);
    expect(service.updateServicePlan).toHaveBeenCalledWith('p1', { isActive: false });

    service.deleteServicePlan.mockImplementation((id: string) =>
      id === 'p2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.selected.set(['p1', 'p2']);
    await component.deleteSelected();
    expect(service.deleteServicePlan).toHaveBeenCalledTimes(2);
    expect(component.bulkResult()?.message).toContain('1 not allowed');
    expect(plansFacade['loadServicePlans']).toHaveBeenCalled();
  });

  it('articles per billing period: add / remove rows, validate and restore them when editing', () => {
    expect(component.inventoryArticleRows('create')).toEqual([]);
    component.addInventoryArticleRow('create');
    expect(component.inventoryArticleRows('create')).toEqual([{ articleId: null, quantity: 1, mode: 'per_period' }]);
    expect(component.isInventoryArticlesValid('create')).toBe(false);

    component.createInventoryArticles[0].articleId = 'a1';
    expect(component.isInventoryArticlesValid('create')).toBe(true);

    component.addInventoryArticleRow('create');
    component.createInventoryArticles[1].articleId = 'a1';
    expect(component.isDuplicateInventoryArticle('create', 1)).toBe(true);
    expect(component.isInventoryArticlesValid('create')).toBe(false);

    component.removeInventoryArticleRow('create', 1);
    expect(component.isInventoryArticlesValid('create')).toBe(true);

    (TestBed.inject(ServicePlansService) as unknown as Record<string, jest.Mock>)['listPlanMeters'] = jest.fn(() =>
      of([]),
    );
    component.openEditModal({
      ...plan('p1'),
      inventoryArticles: [{ articleId: 'a2', quantity: 0.5 }],
    } as ServicePlanResponse);
    expect(component.inventoryArticleRows('edit')).toEqual([{ articleId: 'a2', quantity: 0.5, mode: 'per_period' }]);
  });

  it('new plan: pre-selected integrated provisioning makes Container Manager allowed + mandatory (locked)', () => {
    jest.spyOn(component, 'providerSupportsAddons').mockReturnValue(true);
    jest.spyOn(component, 'supportsProvisioningOptionsSelection').mockReturnValue(true);
    jest
      .spyOn(component, 'serviceEnumIncludes')
      .mockImplementation((_types, _details, _id, value) => value === 'agenstra-controller');
    component.createForm.serviceTypeId = 'st1';

    component.onCreateServiceTypeIdChange([], []);

    expect(component.isProvisioningOptionSelected('create', 'integrated:agenstra-controller')).toBe(true);
    expect(component.isAddonSelected('create', 'cm1')).toBe(true);
    expect(component.isAddonMandatory('create', 'cm1')).toBe(true);
    expect(component.isAddonMandatoryLocked('create', { id: 'cm1', key: CONTAINER_MANAGER_ADDON_KEY } as never)).toBe(
      true,
    );
  });

  it('price currency: edits non-EUR plans with the entered amounts and forces EUR while provider-priced', () => {
    expect(component.planBaseCurrency('create')).toBe('EUR');
    component.setPlanBaseCurrency('create', 'usd');
    expect(component.planBaseCurrency('create')).toBe('USD');
    component.createForm.autoRecalculatePriceDaily = true;
    expect(component.isPlanProviderPriced('create')).toBe(true);
    expect(component.planBaseCurrency('create')).toBe('EUR');
    component.createForm.autoRecalculatePriceDaily = false;
    component.createForm.allowCustomerServerTypeSelection = true;
    expect(component.planBaseCurrency('create')).toBe('EUR');

    (TestBed.inject(ServicePlansService) as unknown as Record<string, jest.Mock>)['listPlanMeters'] = jest.fn(() =>
      of([]),
    );
    const usdPlan = {
      ...plan('p1'),
      basePrice: '9.20',
      marginFixed: '0.92',
      baseCurrency: 'USD',
      baseCurrencyBasePrice: '10.00',
      baseCurrencyMarginFixed: '1.00',
    } as unknown as ServicePlanResponse;

    component.openEditModal(usdPlan);
    expect(component.planBaseCurrency('edit')).toBe('USD');
    expect(component.editForm.basePrice).toBe('10.00');
    expect(component.editForm.marginFixed).toBe('1.00');
    expect(component.formatPlanPrice(usdPlan)).toContain('11');

    component.openEditModal({ ...plan('p2'), basePrice: '5', marginFixed: '1' } as unknown as ServicePlanResponse);
    expect(component.planBaseCurrency('edit')).toBe('EUR');
    expect(component.editForm.basePrice).toBe('5');
  });
});
