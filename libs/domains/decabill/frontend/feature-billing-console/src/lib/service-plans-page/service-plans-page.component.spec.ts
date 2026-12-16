import { TestBed } from '@angular/core/testing';
import {
  AddonsFacade,
  AdminBillingService,
  AdminDnsZonesService,
  ScriptsFacade,
  ScriptsService,
  MetersFacade,
  ServicePlansFacade,
  ServicePlansService,
  ServiceTypesFacade,
  ServiceTypesService,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { firstValueFrom, of, throwError } from 'rxjs';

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

/** Catalog addons: parent -> child-mandatory (-> grandchild, declared + mandatory) and parent -> child-optional. */
const catalogAddons = [
  { id: 'cm1', key: 'container-manager', name: 'CM', compatibleProviders: [] },
  {
    id: 'parent',
    key: 'parent',
    name: 'Parent',
    compatibleProviders: [],
    childAddonIds: ['child-mandatory', 'child-optional'],
    mandatoryChildAddonIds: ['child-mandatory'],
  },
  {
    id: 'child-mandatory',
    key: 'child-mandatory',
    name: 'Child mandatory',
    compatibleProviders: [],
    declaredChildAddons: [{ addonId: 'grandchild', mandatory: true, declared: true }],
  },
  { id: 'child-optional', key: 'child-optional', name: 'Child optional', compatibleProviders: [] },
  { id: 'grandchild', key: 'grandchild', name: 'Grandchild', compatibleProviders: [] },
];
const scripts = [
  {
    id: 'cfg1',
    name: 'Setup',
    childAddonIds: ['child-optional', 'grandchild'],
    mandatoryChildAddonIds: ['grandchild'],
  },
];
/** Integrated scripts (one per integrated stack) are part of the scripts list. */
const integratedStacks = [
  {
    id: 'int-controller',
    key: 'agenstra-controller',
    name: 'Agenstra Controller',
    integrated: true,
    moduleKey: 'agenstra-controller',
    moduleAvailable: true,
    productConfigFields: ['authenticationMethod', 'disableSignup'],
    childAddonIds: ['cm1'],
    mandatoryChildAddonIds: ['cm1'],
    declaredChildAddons: [],
  },
  {
    id: 'int-manager',
    key: 'agenstra-manager',
    name: 'Agenstra Manager',
    integrated: true,
    moduleKey: 'agenstra-manager',
    moduleAvailable: true,
    productConfigFields: ['authenticationMethod', 'git'],
    childAddonIds: [],
    mandatoryChildAddonIds: [],
    declaredChildAddons: [],
  },
];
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
  let dnsZones: { listZones: jest.Mock; getPlanZoneOffers: jest.Mock; setPlanZoneOffers: jest.Mock };
  let component: ServicePlansPageComponent;

  beforeEach(() => {
    service = { updateServicePlan: jest.fn(), deleteServicePlan: jest.fn() };
    plansFacade = facadeStub({
      getServicePlans$: jest.fn(() => of([plan('p1'), plan('p2'), plan('p3', false)])),
      getServicePlansLoading$: jest.fn(() => of(false)),
      getServicePlansError$: jest.fn(() => of(null)),
      loadServicePlans: jest.fn(),
    });
    dnsZones = {
      listZones: jest.fn(() =>
        of([
          { id: 'z1', name: 'apps.example.com', kind: 'platform', allowCustomerSubdomains: true },
          { id: 'z2', name: 'internal.example.com', kind: 'platform', allowCustomerSubdomains: false },
        ]),
      ),
      getPlanZoneOffers: jest.fn(() => of([{ zoneId: 'z1', labelMode: 'custom' }])),
      setPlanZoneOffers: jest.fn(() => of([])),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ServicePlansFacade, useValue: plansFacade },
        {
          provide: ServiceTypesFacade,
          useValue: facadeStub({ getServiceTypes$: jest.fn(() => of([{ id: 'st1', name: 'Docker host' }])) }),
        },
        {
          provide: ScriptsFacade,
          useValue: facadeStub({ getActiveScripts$: jest.fn(() => of([...scripts, ...integratedStacks])) }),
        },
        {
          provide: ScriptsService,
          useValue: facadeStub({}),
        },
        {
          provide: AddonsFacade,
          useValue: facadeStub({ getActiveAddons$: jest.fn(() => of(catalogAddons)) }),
        },
        { provide: MetersFacade, useValue: facadeStub() },
        { provide: ServicePlansService, useValue: service },
        { provide: ServiceTypesService, useValue: facadeStub() },
        { provide: AdminBillingService, useValue: facadeStub() },
        { provide: AdminDnsZonesService, useValue: dnsZones },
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

  it('new plan: pre-selected integrated provisioning no longer forces Container Manager', () => {
    jest.spyOn(component, 'providerSupportsAddons').mockReturnValue(true);
    jest.spyOn(component, 'supportsProvisioningOptionsSelection').mockReturnValue(true);
    jest
      .spyOn(component, 'serviceEnumIncludes')
      .mockImplementation((_types, _details, _id, value) => value === 'agenstra-manager');
    component.createForm.serviceTypeId = 'st1';

    component.onCreateServiceTypeIdChange([], []);

    // Every stack the provider accepts is pre-selected; the manager stack has no child addons.
    expect(component.isProvisioningOptionSelected('create', 'integrated:agenstra-manager')).toBe(true);
    expect(component.isProvisioningOptionSelected('create', 'integrated:agenstra-controller')).toBe(false);
    expect(component.isAddonSelected('create', 'cm1')).toBe(false);
    expect(component.isAddonMandatory('create', 'cm1')).toBe(false);
    expect(component.isAddonMandatoryLocked('create', 'cm1')).toBe(false);
    expect(component.isAddonAllowedLocked('create', 'cm1')).toBe(false);

    // An ordinary addon: tick and untick it freely, also as mandatory.
    component.toggleMandatoryAddon('create', 'cm1', true);
    expect(component.isAddonMandatory('create', 'cm1')).toBe(true);
    component.toggleMandatoryAddon('create', 'cm1', false);
    component.toggleAddon('create', 'cm1', false);
    expect(component.isAddonSelected('create', 'cm1')).toBe(false);
    expect(component.createForm.providerConfigDefaults?.['allowedAddonIds']).toBeUndefined();
  });

  it('offers integrated scripts as integrated options (never as custom) with the fields their stacks declare', async () => {
    const custom = await firstValueFrom(component.scripts$);

    expect(custom.map((script) => script.id)).toEqual(['cfg1']);
    expect(component.integratedStacks().map((stack) => stack.moduleKey)).toEqual([
      'agenstra-controller',
      'agenstra-manager',
    ]);

    component.toggleProvisioningOption('create', 'integrated:agenstra-manager', true);
    expect(component.getSelectedProductConfigFields('create')).toEqual(['authenticationMethod', 'git']);

    component.toggleProvisioningOption('create', 'integrated:agenstra-controller', true);
    expect(component.getSelectedProductConfigFields('create').sort()).toEqual([
      'authenticationMethod',
      'disableSignup',
      'git',
    ]);
  });

  describe('child addons', () => {
    beforeEach(() => {
      jest.spyOn(component, 'providerSupportsAddons').mockReturnValue(true);
      component.createForm.serviceTypeId = 'st1';
    });

    it('ticking an addon ticks its children transitively and locks the mandatory ones while it is allowed', () => {
      component.toggleAddon('create', 'parent', true);

      expect(component.createForm.providerConfigDefaults?.['allowedAddonIds']).toEqual([
        'parent',
        'child-mandatory',
        'grandchild',
        'child-optional',
      ]);
      expect(component.isAddonAllowedLocked('create', 'child-mandatory')).toBe(true);
      expect(component.isAddonAllowedLocked('create', 'grandchild')).toBe(true);
      expect(component.isAddonAllowedLocked('create', 'child-optional')).toBe(false);
      expect(component.addonLockHint('create', 'child-mandatory')).toBe('Required by Parent');
      expect(component.addonLockHint('create', 'grandchild')).toBe('Required by Child mandatory');
      expect(component.addonLockHint('create', 'child-optional')).toBeNull();

      // Locked children cannot be unticked, optional ones can.
      component.toggleAddon('create', 'child-mandatory', false);
      expect(component.isAddonSelected('create', 'child-mandatory')).toBe(true);
      component.toggleAddon('create', 'child-optional', false);
      expect(component.isAddonSelected('create', 'child-optional')).toBe(false);

      // Unticking the parent unlocks its children but leaves them ticked.
      component.toggleAddon('create', 'parent', false);
      expect(component.isAddonSelected('create', 'child-mandatory')).toBe(true);
      expect(component.isAddonAllowedLocked('create', 'child-mandatory')).toBe(false);
      component.toggleAddon('create', 'child-mandatory', false);
      expect(component.isAddonSelected('create', 'child-mandatory')).toBe(false);
    });

    it('a plan-mandatory parent locks the mandatory checkbox of its mandatory children', () => {
      component.toggleMandatoryAddon('create', 'parent', true);

      expect(component.isAddonMandatory('create', 'child-mandatory')).toBe(true);
      expect(component.isAddonMandatoryLocked('create', 'child-mandatory')).toBe(true);
      expect(component.isAddonMandatoryLocked('create', 'grandchild')).toBe(true);
      expect(component.isAddonMandatory('create', 'child-optional')).toBe(false);

      component.toggleMandatoryAddon('create', 'child-mandatory', false);
      expect(component.isAddonMandatory('create', 'child-mandatory')).toBe(true);
      // Only the admin's own choice is stored; the server adds mandatory children on save.
      expect(component.createForm.providerConfigDefaults?.['mandatoryAddonIds']).toEqual(['parent']);

      component.toggleMandatoryAddon('create', 'parent', false);
      expect(component.isAddonMandatory('create', 'child-mandatory')).toBe(false);
      component.toggleMandatoryAddon('create', 'child-optional', true);
      expect(component.isAddonMandatory('create', 'child-optional')).toBe(true);
    });

    it('ticking a script option ticks its children and locks the mandatory ones while ticked', () => {
      component.toggleProvisioningOption('create', 'custom:cfg1', true);

      expect(component.isAddonSelected('create', 'child-optional')).toBe(true);
      expect(component.isAddonSelected('create', 'grandchild')).toBe(true);
      expect(component.isAddonAllowedLocked('create', 'grandchild')).toBe(true);
      expect(component.isAddonAllowedLocked('create', 'child-optional')).toBe(false);
      expect(component.addonLockHint('create', 'grandchild')).toBe('Required by Setup');

      component.toggleProvisioningOption('create', 'custom:cfg1', false);
      expect(component.isAddonAllowedLocked('create', 'grandchild')).toBe(false);
      expect(component.isAddonSelected('create', 'grandchild')).toBe(true);
    });

    it('ticking an integrated stack ticks the children of its integrated script', () => {
      component.toggleProvisioningOption('create', 'integrated:agenstra-controller', true);

      expect(component.isAddonSelected('create', 'cm1')).toBe(true);
      expect(component.isAddonAllowedLocked('create', 'cm1')).toBe(true);
      expect(component.isAddonMandatory('create', 'cm1')).toBe(false);
      expect(component.addonLockHint('create', 'cm1')).toBe('Required by Agenstra Controller');
    });
  });

  it('DNS zones: both dialogs list the offerable platform zones, edit with the offers of the plan', () => {
    component.openCreateModal();

    expect(dnsZones.getPlanZoneOffers).not.toHaveBeenCalled();
    expect(component.dnsZoneOffers.zones().map((zone) => zone.id)).toEqual(['z1']);
    expect(component.dnsZoneOffers.offers('create')).toEqual([]);

    Object.assign(service, { listPlanMeters: jest.fn(() => of([])) });
    component.openEditModal(plan('p1'));

    expect(dnsZones.getPlanZoneOffers).toHaveBeenCalledWith('p1');
    expect(component.dnsZoneOffers.offers('edit')).toEqual([{ zoneId: 'z1', labelMode: 'custom' }]);
    expect(component.dnsZoneOffers.editChanges()).toBeNull();
  });

  it('OS images: allow-list and defaults follow the provisioning options; submit keeps only current providers', () => {
    const image = (id: string) => ({
      id,
      providerImage: id,
      distribution: id.split('-')[0],
      version: id.split('-')[1],
      label: id,
      architectures: [],
    });
    const providers = jest.spyOn(component, 'osImageProviders').mockReturnValue(['hetzner']);

    // Fedora is outside the built-in provisioning list.
    component.osImageCatalogs.catalogs.set({ hetzner: [image('ubuntu-26.04'), image('fedora-44')] });
    component.createForm.serviceTypeId = 'st1';
    component.createForm.name = 'OS plan';
    component.createProvisioningOptionKeys = new Set(['none']);

    expect(component.allowedOsImageMultiOptions('create').map((option) => [option.value, option.disabled])).toEqual([
      ['ubuntu-26.04', undefined],
      ['fedora-44', true],
    ]);
    expect(component.defaultOsImageOptions('create', 'hetzner').map((option) => option.disabled)).toEqual([
      false,
      true,
    ]);

    component.createForm.allowCustomerOsImageSelection = true;
    component.onAllowedOsImagesChange('create', ['ubuntu-26.04', 'bogus', 'ubuntu-26.04']);
    component.onDefaultOsImageChange('create', 'ubuntu-26.04');
    component.createForm.providerConfigDefaults = {
      ...component.createForm.providerConfigDefaults,
      osImageByProvider: { gone: 'debian-12' },
    };
    expect(component.isDefaultOsImageInvalid('create', 'hetzner', 'ubuntu-26.04')).toBe(false);
    expect(component.isDefaultOsImageInvalid('create', 'hetzner', 'fedora-44')).toBe(true);

    component.onSubmitCreate();

    const createPlan = plansFacade['createServicePlan'] as jest.Mock;

    expect(createPlan).toHaveBeenLastCalledWith(
      expect.objectContaining({
        allowCustomerOsImageSelection: true,
        allowedOsImages: ['ubuntu-26.04'],
        providerConfigDefaults: expect.objectContaining({ osImage: 'ubuntu-26.04' }),
      }),
    );
    expect(createPlan.mock.lastCall?.[0].providerConfigDefaults).not.toHaveProperty('osImageByProvider');

    // Several image providers: one default per provider, stale providers pruned, no top-level default.
    providers.mockReturnValue(['hetzner', 'digital-ocean']);
    component.onDefaultOsImageForProviderChange('create', 'hetzner', 'ubuntu-26.04');
    component.onSubmitCreate();

    expect(createPlan.mock.lastCall?.[0].providerConfigDefaults.osImageByProvider).toEqual({ hetzner: 'ubuntu-26.04' });
    expect(createPlan.mock.lastCall?.[0].providerConfigDefaults).not.toHaveProperty('osImage');

    // Turning selection off clears the allow-list; no image providers drop the OS settings.
    component.createForm.allowCustomerOsImageSelection = false;
    component.onAllowCustomerOsImageSelectionChange('create');
    expect(component.createAllowedOsImages).toEqual([]);
    providers.mockReturnValue([]);
    component.onSubmitCreate();
    expect(createPlan.mock.lastCall?.[0]).toEqual(expect.objectContaining({ allowCustomerOsImageSelection: false }));
    expect(createPlan.mock.lastCall?.[0].providerConfigDefaults ?? {}).not.toHaveProperty('osImageByProvider');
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
