import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AvailabilityService,
  ServicePlansFacade,
  ServicePlansService,
  ServiceTypesFacade,
  ServiceTypesService,
  type OrderProvisioningOption,
  type PlanAddonOptionDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { createEmptyOfferFormLine, type OfferFormLineItem } from '../../admin-offers-page/admin-offer-form.util';

import { PlanOrderConfiguratorComponent } from './plan-order-configurator.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

// jsdom has no structuredClone (used to copy the stored add-on configs).
globalThis.structuredClone ??= <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function addon(id: string, overrides: Partial<PlanAddonOptionDto> = {}): PlanAddonOptionDto {
  return {
    id,
    key: id,
    name: `Addon ${id}`,
    implementationType: 'module',
    periodPrice: 1,
    orderFields: [],
    mandatory: false,
    compatibleProviders: [],
    ...overrides,
  };
}

const osCatalog = ['ubuntu-22.04', 'ubuntu-24.04', 'debian-12'].map((id) => ({
  id,
  providerImage: id,
  distribution: id.split('-')[0],
  version: id.split('-')[1],
  label: id,
  architectures: [],
}));

describe('PlanOrderConfiguratorComponent (stored lines)', () => {
  const plan = {
    id: 'plan-1',
    name: 'Plan',
    serviceTypeId: 'st-1',
    allowCustomerProviderSelection: false,
    allowCustomerServerTypeSelection: false,
    providerConfigDefaults: {},
  };
  const options: OrderProvisioningOption[] = [
    {
      optionKey: 'custom:cfg-x',
      type: 'custom',
      scriptId: 'cfg-x',
      label: 'With X',
      childAddons: [{ addonId: 'x', mandatory: true }],
    },
    { optionKey: 'custom:cfg-plain', type: 'custom', scriptId: 'cfg-plain', label: 'Plain', childAddons: [] },
  ];
  const addons = [
    addon('a', {
      childAddons: [
        { addonId: 'b', mandatory: true },
        { addonId: 'o', mandatory: false },
      ],
    }),
    addon('b'),
    addon('o'),
    addon('x', { orderFields: [{ key: 'TOKEN', label: 'Token', required: false, hasDefault: false }] }),
  ];
  let servicePlansService: Record<string, jest.Mock>;
  let component: PlanOrderConfiguratorComponent;

  function create(line: OfferFormLineItem): PlanOrderConfiguratorComponent {
    const instance = TestBed.runInInjectionContext(() => new PlanOrderConfiguratorComponent());

    instance.prefix = 'offer';
    instance.lineIndex = 0;
    instance.line = line;
    instance.planId = line.planId;

    return instance;
  }

  function storedLine(): OfferFormLineItem {
    return {
      ...createEmptyOfferFormLine('plan' as never),
      planId: 'plan-1',
      addonIds: ['x', 'a', 'b'],
      addonConfigs: { x: { TOKEN: 'stored-token' } },
      requestedConfig: {
        service: 'custom',
        provisioningOptionKey: 'custom:cfg-plain',
        env: { APP_NAME: 'stored-app' },
      },
    };
  }

  beforeEach(() => {
    servicePlansService = {
      getOrderAddons: jest.fn(() => of(addons)),
      getOrderProvisioningOptions: jest.fn(() => of(options)),
      getScriptOrderFields: jest.fn(() =>
        of([{ key: 'APP_NAME', label: 'App name', required: false, hasDefault: false }]),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ServicePlansFacade,
          useValue: { getServicePlans$: () => of([plan]), loadServicePlans: jest.fn() },
        },
        { provide: ServicePlansService, useValue: servicePlansService },
        {
          provide: ServiceTypesFacade,
          useValue: {
            getServiceTypes$: () => of([{ id: 'st-1', provider: 'hetzner', allowedProviders: ['hetzner'] }]),
            getServiceTypesLoading$: () => of(false),
            getProviderDetails$: () => of([]),
            getProviderDetailsLoading$: () => of(false),
            loadServiceTypes: jest.fn(),
            loadProviderDetails: jest.fn(),
          },
        },
        {
          provide: ServiceTypesService,
          useValue: {
            getProviderLocations: jest.fn(() => of([])),
            getProviderServerTypes: jest.fn(() => of([])),
            getProviderOsImages: jest.fn(() => of(osCatalog)),
          },
        },
        { provide: AvailabilityService, useValue: { previewPricing: jest.fn(() => of({ addonLines: [] })) } },
        { provide: ChangeDetectorRef, useValue: { detectChanges: jest.fn(), markForCheck: jest.fn() } },
      ],
    });
  });

  it('keeps the stored add-ons, their config and the provisioning choice on first load', () => {
    const line = storedLine();

    component = create(line);
    component.ngOnInit();

    expect(component.provisioningOptionKey).toBe('custom:cfg-plain');
    // X was required by the other option only; it stays as the customer's own pick from the stored line.
    expect([...component.addonIds]).toEqual(['x', 'a', 'b']);
    expect(line.addonIds).toEqual(['x', 'a', 'b']);
    expect(component.isAddonLocked('b')).toBe(true);
    // The optional child of A is not re-added: the stored line did not pick it.
    expect(component.isAddonSelected('o')).toBe(false);
    expect(line.addonConfigs).toEqual({ x: { TOKEN: 'stored-token' } });
    expect(component.customEnv).toEqual({ APP_NAME: 'stored-app' });
    expect(line.requestedConfig['provisioningOptionKey']).toBe('custom:cfg-plain');
  });

  it('restores the provisioning choice from the server snapshot of a stored offer line', () => {
    // Stored offer lines carry the effective config (`service` / `scriptId`), not the option key.
    const line = {
      ...storedLine(),
      requestedConfig: { service: 'custom', scriptId: 'cfg-plain', env: { APP_NAME: 'stored-app' } },
    };

    component = create(line);
    component.ngOnInit();

    expect(component.provisioningOptionKey).toBe('custom:cfg-plain');
    expect(component.customEnv).toEqual({ APP_NAME: 'stored-app' });
    expect(line.requestedConfig['provisioningOptionKey']).toBe('custom:cfg-plain');
  });

  it('hydrates again when the line input changes to another stored line of the same plan', () => {
    component = create(storedLine());
    component.ngOnInit();

    const other = { ...storedLine(), addonIds: ['a', 'b'], addonConfigs: {} };

    component.line = other;
    component.ngOnChanges({
      line: { currentValue: other, previousValue: null, firstChange: false, isFirstChange: () => false },
    });

    expect([...component.addonIds]).toEqual(['a', 'b']);
    expect(other.addonIds).toEqual(['a', 'b']);
  });

  it('starts empty after the host cleared the line for a new plan', () => {
    const line = storedLine();

    component = create(line);
    component.ngOnInit();

    // The offer line editor clears the line when the plan changes.
    line.planId = 'plan-1';
    line.addonIds = [];
    line.addonConfigs = {};
    line.requestedConfig = {};
    component.planId = 'plan-1';
    component.ngOnChanges({
      planId: { currentValue: 'plan-1', previousValue: 'plan-0', firstChange: false, isFirstChange: () => false },
    });

    // New line: first option selected, its mandatory child locked, nothing else picked.
    expect(component.provisioningOptionKey).toBe('custom:cfg-x');
    expect([...component.addonIds]).toEqual(['x']);
    expect(component.isAddonLocked('x')).toBe(true);
    expect(component.customEnv).toEqual({ APP_NAME: '' });
  });

  it('resets the state when the plan changes inside the configurator', () => {
    component = create(storedLine());
    component.ngOnInit();
    component.onPlanIdChange();

    expect(component.customEnv).toEqual({ APP_NAME: '' });
    expect(component.provisioningOptionKey).toBe('custom:cfg-x');
  });

  it('offers the compatible OS images, preselects the plan default and sends the choice when allowed', () => {
    const mutablePlan = plan as Record<string, unknown>;

    Object.assign(mutablePlan, {
      allowCustomerOsImageSelection: true,
      allowedOsImages: [],
      providerConfigDefaults: { osImage: 'ubuntu-24.04' },
    });

    try {
      component = create(storedLine());
      component.ngOnInit();

      expect(component.showOsImagePicker()).toBe(true);
      expect(component.osImageResolution().selectable).toEqual(['ubuntu-24.04', 'ubuntu-22.04', 'debian-12']);
      expect(component.line.requestedConfig['osImage']).toBe('ubuntu-24.04');

      component.onOsImageChange('debian-12');
      expect(component.line.requestedConfig['osImage']).toBe('debian-12');

      // An addon that only runs on older Ubuntu narrows the set; the choice falls back to the newest Ubuntu left.
      servicePlansService['getOrderAddons'].mockReturnValue(
        of(addons.map((entry) => (entry.id === 'a' ? { ...entry, compatibleOsImages: ['ubuntu<24.04'] } : entry))),
      );
      component = create(storedLine());
      component.ngOnInit();

      const resolution = component.osImageResolution();

      expect(resolution.selectable).toEqual(['ubuntu-22.04']);
      expect(resolution.choices.find((choice) => choice.id === 'debian-12')).toEqual(
        expect.objectContaining({ disabled: true, reason: expect.stringContaining('Addon a') }),
      );
      expect(component.line.requestedConfig['osImage']).toBe('ubuntu-22.04');

      mutablePlan['allowCustomerOsImageSelection'] = false;
      component = create(storedLine());
      component.ngOnInit();

      expect(component.showOsImagePicker()).toBe(false);
      expect(component.line.requestedConfig).not.toHaveProperty('osImage');
    } finally {
      Object.assign(mutablePlan, { providerConfigDefaults: {} });
      delete mutablePlan['allowCustomerOsImageSelection'];
      delete mutablePlan['allowedOsImages'];
    }
  });
});

describe('PlanOrderConfiguratorComponent (providers and regions)', () => {
  const regionSchema = (regions: string[]) => ({ properties: { region: { type: 'string', enum: regions } } });
  const providers = [
    { id: 'hetzner', displayName: 'Hetzner', configSchema: regionSchema(['fsn1', 'nbg1']) },
    {
      id: 'aws',
      displayName: 'AWS',
      hasRegionalCatalog: true,
      configSchema: regionSchema(['eu-central-1', 'us-east-1']),
    },
  ];
  const plan = {
    id: 'plan-1',
    name: 'Plan',
    serviceTypeId: 'st-1',
    allowCustomerProviderSelection: true,
    allowedProviders: ['hetzner', 'vultr', 'aws'],
    orderableProviders: ['hetzner', 'aws'],
    allowCustomerLocationSelection: true,
    allowCustomerServerTypeSelection: true,
    allowedServerTypes: ['cx22', 't3.small', 't3.medium'],
    providerConfigDefaults: { geographyByProvider: { aws: 'eu-central-1', hetzner: 'fsn1' } },
  };
  let getProviderServerTypes: jest.Mock;
  let component: PlanOrderConfiguratorComponent;
  let accountRegions: string[];

  beforeEach(() => {
    accountRegions = [];
    getProviderServerTypes = jest.fn((providerId: string, _type?: string, _plan?: string, region?: string) =>
      of(
        (providerId === 'hetzner' ? ['cx22'] : region === 'us-east-1' ? ['t3.medium'] : ['t3.small', 't3.medium']).map(
          (id) => ({ id, name: id, cores: 2, memory: 2, disk: 32 }),
        ),
      ),
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ServicePlansFacade,
          useValue: { getServicePlans$: () => of([plan]), loadServicePlans: jest.fn() },
        },
        {
          provide: ServicePlansService,
          useValue: {
            getOrderAddons: () => of([]),
            getOrderProvisioningOptions: () => of([]),
            getScriptOrderFields: () => of([]),
          },
        },
        {
          provide: ServiceTypesFacade,
          useValue: {
            getServiceTypes$: () => of([{ id: 'st-1', provider: 'hetzner', allowedProviders: plan.allowedProviders }]),
            getServiceTypesLoading$: () => of(false),
            getProviderDetails$: () => of(providers),
            getProviderDetailsLoading$: () => of(false),
            loadServiceTypes: jest.fn(),
            loadProviderDetails: jest.fn(),
          },
        },
        {
          provide: ServiceTypesService,
          useValue: {
            getProviderLocations: () => of(accountRegions.map((id) => ({ id, name: id }))),
            getProviderServerTypes,
            getProviderOsImages: () => of(osCatalog),
          },
        },
        { provide: AvailabilityService, useValue: { previewPricing: jest.fn(() => of({ addonLines: [] })) } },
        { provide: ChangeDetectorRef, useValue: { detectChanges: jest.fn(), markForCheck: jest.fn() } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new PlanOrderConfiguratorComponent());
    component.prefix = 'offer';
    component.lineIndex = 0;
    component.line = { ...createEmptyOfferFormLine('plan' as never), planId: 'plan-1' };
    component.planId = 'plan-1';
    component.onPlanIdChange();
  });

  it('offers only providers with platform credentials', () => {
    expect(component.providerOptions()).toEqual(['hetzner', 'aws']);

    component.line.customerCloud = true;

    expect(component.providerOptions()).toEqual(['hetzner', 'vultr', 'aws']);
  });

  it('loads the server types of the region for providers with regional prices', () => {
    expect(getProviderServerTypes).toHaveBeenLastCalledWith('hetzner', 'st-1', 'plan-1', undefined);

    component.provisioningProvider = 'aws';
    component.onProviderChange();

    expect(component.provisioningLocation).toBe('eu-central-1');
    expect(getProviderServerTypes).toHaveBeenLastCalledWith('aws', 'st-1', 'plan-1', 'eu-central-1');

    component.provisioningServerType = 't3.medium';
    component.provisioningLocation = 'us-east-1';
    component.onLocationChange();

    expect(getProviderServerTypes).toHaveBeenLastCalledWith('aws', 'st-1', 'plan-1', 'us-east-1');
    expect(component.provisioningServerType).toBe('t3.medium');
  });

  it('leaves out regions the provider account does not offer', () => {
    accountRegions = ['us-east-1'];
    component.provisioningProvider = 'aws';
    component.onProviderChange();

    expect(component.locationOptions).toEqual(['us-east-1']);
    expect(component.provisioningLocation).toBe('us-east-1');
    expect(getProviderServerTypes).toHaveBeenLastCalledWith('aws', 'st-1', 'plan-1', 'us-east-1');
  });

  it('does not reload server types on a region change of other providers', () => {
    const calls = getProviderServerTypes.mock.calls.length;

    component.provisioningLocation = 'nbg1';
    component.onLocationChange();

    expect(getProviderServerTypes).toHaveBeenCalledTimes(calls);
  });
});
