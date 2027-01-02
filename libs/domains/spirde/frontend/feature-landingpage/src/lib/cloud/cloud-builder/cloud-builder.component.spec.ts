import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { PublicPlanBuilderService, ServicePlansFacade } from '@forepath/decabill/frontend/data-access-portal';
import { LandingCurrencyService } from '@forepath/shared/frontend/feature-landingpage';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';
import { of, throwError } from 'rxjs';

import { SpirdeCloudBuilderComponent } from './cloud-builder.component';

const plan = (id: string) => ({
  id,
  name: id,
  description: null,
  billingIntervalType: 'month',
  billingIntervalValue: 1,
  currency: 'EUR',
  totalGross: 11.9,
});
const server = (id: string) => ({ id, name: id, cores: 2, memory: 4, disk: 40, priceNet: 10, priceGross: 11.9 });
const application = (name: string, minMemoryMb: number, minDiskGb: number) => ({
  name,
  title: { en: name },
  summary: { en: name },
  categories: [],
  license: 'MIT',
  homepage: null,
  appVersion: '1',
  icon: null,
  minMemoryMb,
  minDiskGb,
});
const store = {
  id: 'store',
  name: 'Application Store',
  description: null,
  mandatory: false,
  priceNet: 0,
  priceGross: 0,
  usageBased: false,
  preselected: true,
  feature: 'application-store',
  fields: [],
};
const options = (overrides = {}) => ({
  planId: 'flex',
  currency: 'EUR',
  taxRate: 19,
  billingIntervalType: 'month',
  billingIntervalValue: 1,
  customerCloudAccountMode: 'optional',
  customerCloud: false,
  allowCustomerProviderSelection: true,
  allowCustomerLocationSelection: true,
  allowCustomerServerTypeSelection: true,
  providers: [{ id: 'hetzner', name: 'Hetzner' }],
  provider: 'hetzner',
  regions: [{ id: 'fsn1', name: 'Falkenstein' }],
  region: 'fsn1',
  serverTypes: [server('small'), server('large')],
  serverType: 'small',
  addons: [
    {
      id: 'base',
      name: 'Base',
      description: null,
      mandatory: true,
      priceNet: 0,
      priceGross: 0,
      usageBased: false,
      preselected: false,
      feature: null,
      fields: [],
    },
    {
      id: 'extra',
      name: 'Extra',
      description: null,
      mandatory: false,
      priceNet: 1,
      priceGross: 1.19,
      usageBased: false,
      preselected: false,
      feature: null,
      fields: [],
    },
  ],
  usageBased: false,
  ...overrides,
});
const estimate = {
  planId: 'flex',
  currency: 'EUR',
  customerCloud: false,
  planNet: 10,
  addons: [],
  totalNet: 10,
  taxRate: 19,
  taxTotal: 1.9,
  totalGross: 11.9,
};

describe('SpirdeCloudBuilderComponent', () => {
  let fixture: ComponentFixture<SpirdeCloudBuilderComponent>;
  let builder: { getOptions: jest.Mock; estimate: jest.Mock; listApplications: jest.Mock };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const settle = () => {
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();
  };

  function setup(query?: string | Record<string, string>, plans = [plan('starter'), plan('flex')]): void {
    builder = {
      getOptions: jest.fn(() => of(options())),
      estimate: jest.fn(() => of(estimate)),
      listApplications: jest.fn(() => of([application('nextcloud', 1536, 10), application('opensearch', 3072, 20)])),
    };
    TestBed.configureTestingModule({
      imports: [SpirdeCloudBuilderComponent],
      providers: [
        provideRouter([]),
        { provide: PublicPlanBuilderService, useValue: builder },
        {
          provide: ServicePlansFacade,
          useValue: {
            loadServicePlans: jest.fn(),
            getServicePlans$: () => of(plans),
            getServicePlansLoaded$: () => of(true),
            getServicePlansError$: () => of(null),
          },
        },
        { provide: LandingCurrencyService, useValue: { selected: signal('EUR') } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(typeof query === 'string' ? { plan: query } : (query ?? {})) },
          },
        },
        {
          provide: ENVIRONMENT,
          useValue: { application: { production: false }, landing: { urls: { portal: 'http://portal' } } },
        },
      ],
    });
    fixture = TestBed.createComponent(SpirdeCloudBuilderComponent);
  }

  it('starts with the linked plan and shows its price', fakeAsync(() => {
    setup('flex');
    settle();

    expect(builder.getOptions).toHaveBeenCalledWith('flex', expect.objectContaining({ currency: 'EUR' }));
    expect(builder.estimate).toHaveBeenCalledWith(
      'flex',
      expect.objectContaining({ serverType: 'small', addonIds: [] }),
    );
    expect(fixture.nativeElement.querySelector('[data-testid="builder-total"]').textContent).toContain('11.90');
  }));

  it('falls back to the first plan when the linked one is gone', fakeAsync(() => {
    setup('gone');
    settle();

    expect(builder.getOptions).toHaveBeenCalledWith('starter', expect.anything());
  }));

  it('hands the selection to the portal', fakeAsync(() => {
    setup('flex');
    settle();
    fixture.componentInstance.serverType.set('large');
    fixture.componentInstance.toggleAddon('extra');
    settle();

    expect(builder.estimate).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.orderUrl()).toBe(
      'http://portal/orders/subscriptions?order=true&plan=flex&provider=hetzner&region=fsn1&serverType=large&addons=extra',
    );
  }));

  it('lets the visitor pick the operating system and leaves out what does not run on it', fakeAsync(() => {
    const image = (distribution: string, version: string, architectures: string[] = []) => ({
      id: `${distribution}-${version}`,
      label: `${distribution} ${version}`,
      distribution,
      version,
      architectures,
    });

    setup('flex');
    builder.getOptions.mockReturnValue(
      of(
        options({
          serverTypes: [server('small'), { ...server('large'), architecture: 'arm' }],
          allowCustomerOsImageSelection: true,
          osImages: [
            image('ubuntu', '26.04'),
            image('ubuntu', '24.04'),
            image('rocky', '10', ['x86']),
            image('debian', '13'),
          ],
          osImage: 'ubuntu-26.04',
          addons: [{ ...store, incompatibleOsImages: ['debian-13'] }],
        }),
      ),
    );
    settle();

    const component = fixture.componentInstance;
    const radios = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('input[name="system"]'),
    ];

    expect(component.operatingSystems().map(({ name }) => name)).toEqual(['Ubuntu', 'Debian', 'Rocky Linux']);
    expect(radios().map(({ checked }) => checked)).toEqual([true, false, false]);
    expect(component.orderUrl()).toContain('osImage=ubuntu-26.04');
    expect(component.systemVersions()?.map(({ version }) => version)).toEqual(['26.04', '24.04']);

    component.osImageChoice.set('ubuntu-24.04');
    settle();
    expect(component.orderUrl()).toContain('osImage=ubuntu-24.04');
    expect(builder.estimate).toHaveBeenCalledTimes(1);

    radios()[1].dispatchEvent(new Event('change'));
    settle();
    expect(component.orderUrl()).toContain('osImage=debian-13');
    expect(component.addonIds().size).toBe(0);
    expect(text()).toContain('Not available for this operating system');

    // No Rocky image for the processor of the larger server: back to the system of the plan.
    component.osImageChoice.set('rocky-10');
    component.serverType.set('large');
    settle();
    expect(component.osImage()).toBe('ubuntu-26.04');
    expect([...component.addonIds()]).toEqual(['store']);
  }));

  it('asks for no operating system when the plan does not leave it to customers', fakeAsync(() => {
    setup('flex');
    settle();

    expect(fixture.nativeElement.querySelector('[data-testid="builder-systems"]')).toBeNull();
    expect(fixture.componentInstance.orderUrl()).not.toContain('osImage');
    expect(text()).not.toContain('operating system in the portal');

    // The choice exists, but the images of the provider are only known with the customer's account.
    builder.getOptions.mockReturnValue(
      of(options({ allowCustomerOsImageSelection: true, osImages: [], osImage: null })),
    );
    fixture.componentInstance.selectProvider('aws');
    settle();
    expect(text()).toContain('operating system in the portal');
  }));

  it('drops server and add-ons that another provider does not have', fakeAsync(() => {
    setup('flex');
    settle();
    fixture.componentInstance.toggleAddon('extra');
    builder.getOptions.mockReturnValue(
      of(options({ serverTypes: [server('other')], serverType: 'other', addons: [] })),
    );
    fixture.componentInstance.selectProvider('digital-ocean');
    settle();

    expect(fixture.componentInstance.serverType()).toBe('other');
    expect(fixture.componentInstance.addonIds().size).toBe(0);
  }));

  it('starts with the free add-ons and remembers what the visitor switched off', fakeAsync(() => {
    setup('flex');
    builder.getOptions.mockReturnValue(of(options({ addons: [store] })));
    settle();
    expect([...fixture.componentInstance.addonIds()]).toEqual(['store']);

    fixture.componentInstance.toggleAddon('store');
    fixture.componentInstance.selectProvider('digital-ocean');
    settle();
    expect(fixture.componentInstance.addonIds().size).toBe(0);
    expect(fixture.nativeElement.querySelector('framework-spirde-app-picker')).toBeNull();
  }));

  it('looks for a plan with the wanted application and starts with it', fakeAsync(() => {
    setup({ app: 'nextcloud' });
    builder.getOptions.mockImplementation(((planId: string) =>
      of(options({ planId, addons: planId === 'flex' ? [{ ...store, preselected: false }] : [] }))) as never);
    settle();
    settle();

    expect(fixture.componentInstance.planId()).toBe('flex');
    expect([...fixture.componentInstance.addonIds()]).toEqual(['store']);
    expect(text()).toContain('at least 1.5 GB RAM');
  }));

  it('says so when no plan offers the wanted function', fakeAsync(() => {
    setup({ feature: 'antivirus' });
    builder.getOptions.mockImplementation(((planId: string) => of(options({ planId }))) as never);
    settle();
    settle();

    expect(builder.getOptions.mock.calls.map(([planId]: unknown[]) => planId)).toEqual(['starter', 'flex', 'starter']);
    expect(fixture.componentInstance.planId()).toBe('starter');
    expect(text()).toContain('does not offer the function');
  }));

  it('lets the visitor configure add-ons and hands the choices of active ones over', fakeAsync(() => {
    const field = {
      key: 'UPDATES_DEFAULT_AUTOMATIC',
      label: 'Automatic updates',
      options: [
        { value: 'security', label: 'Security updates' },
        { value: 'all', label: 'All updates' },
      ],
      defaultValue: 'security',
    };

    setup('flex');
    builder.getOptions.mockReturnValue(of(options({ addons: [{ ...store, id: 'updates', fields: [field] }] })));
    settle();

    const select = fixture.nativeElement.querySelector('.spirde-settings select') as HTMLSelectElement;

    expect(select.value).toBe('security');
    expect(fixture.componentInstance.orderUrl()).not.toContain('addonConfigs');

    select.value = 'all';
    select.dispatchEvent(new Event('change'));
    settle();
    expect(fixture.componentInstance.orderUrl()).toContain('addonConfigs=updates.UPDATES_DEFAULT_AUTOMATIC.all');

    fixture.componentInstance.toggleAddon('updates');
    settle();
    expect(fixture.componentInstance.orderUrl()).not.toContain('addonConfigs');
    expect(fixture.nativeElement.querySelector('.spirde-settings')).toBeNull();
  }));

  it('checks the server size against the chosen applications', fakeAsync(() => {
    setup('flex');
    builder.getOptions.mockReturnValue(of(options({ addons: [store] })));
    settle();

    fixture.componentInstance.apps.set(['nextcloud']);
    settle();
    expect(text()).toContain('at least 1.5 GB RAM and 10 GB');
    expect(text()).toContain('large enough');

    fixture.componentInstance.apps.set(['nextcloud', 'opensearch']);
    settle();
    expect(text()).toContain('choose a larger server');
  }));

  it('offers no order when the location has no server', fakeAsync(() => {
    setup('flex');
    builder.getOptions.mockReturnValue(of(options({ serverTypes: [], serverType: null })));
    settle();

    expect(builder.estimate).not.toHaveBeenCalled();
    expect(text()).toContain('pick another location');
    expect(text()).not.toContain('Continue in the portal');
  }));

  it('tells unavailable selections from failed prices', fakeAsync(() => {
    setup('flex');
    builder.estimate.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    settle();
    expect(fixture.componentInstance.estimate().state).toBe('rejected');

    builder.estimate.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    fixture.componentInstance.retry();
    settle();
    expect(fixture.componentInstance.estimate().state).toBe('failed');
    expect(text()).toContain('Try again');
  }));

  it('points to the contact page without plans', fakeAsync(() => {
    setup(undefined, []);
    settle();

    expect(builder.getOptions).not.toHaveBeenCalled();
    expect(text()).toContain('Talk to us');
  }));

  it('shows the default server and points to the portal when only the own account can list servers', fakeAsync(() => {
    setup('flex');
    builder.getOptions.mockReturnValue(
      of(
        options({
          customerCloud: true,
          providers: [{ id: 'aws', name: 'AWS' }],
          provider: 'aws',
          serverTypes: [],
          serverType: 't3.medium',
          serverTypesAtOrder: true,
        }),
      ),
    );
    builder.estimate.mockReturnValue(of({ ...estimate, customerCloud: true, totalGross: 0, priceAtOrder: true }));
    settle();

    expect(text()).toContain('t3.medium');
    expect(text()).toContain('no access to the server list of AWS');
    expect(text()).toContain('You see it in the portal before you order');
    expect(fixture.nativeElement.querySelector('[data-testid="builder-total"]')).toBeNull();
    expect(builder.estimate).toHaveBeenCalledWith('flex', expect.objectContaining({ serverType: 't3.medium' }));
    expect(fixture.componentInstance.orderUrl()).toContain('serverType=t3.medium');
  }));

  it('shows only the notice without a known default, and no notice without the choice', fakeAsync(() => {
    setup('flex');
    const offer = { customerCloud: true, serverTypes: [] };

    builder.getOptions.mockReturnValue(of(options({ ...offer, serverType: null, serverTypesAtOrder: true })));
    settle();
    expect(text()).toContain('no access to the server list');
    expect(text()).not.toContain('Default server of this plan');

    builder.getOptions.mockReturnValue(
      of(options({ ...offer, allowCustomerServerTypeSelection: false, serverType: 't3.medium' })),
    );
    fixture.componentInstance.retry();
    settle();
    expect(text()).toContain('Default server of this plan');
    expect(text()).not.toContain('no access to the server list');
  }));

  it('lists many servers in a select', fakeAsync(() => {
    setup('flex');
    builder.getOptions.mockReturnValue(
      of(options({ serverTypes: Array.from({ length: 13 }, (_, index) => server(`s${index}`)), serverType: 's0' })),
    );
    settle();

    const list: HTMLSelectElement = fixture.nativeElement.querySelector('[data-testid="builder-server-list"]');

    expect(list.options).toHaveLength(13);
    list.value = 's5';
    list.dispatchEvent(new Event('change'));
    settle();
    expect(builder.estimate).toHaveBeenLastCalledWith('flex', expect.objectContaining({ serverType: 's5' }));
  }));
});
