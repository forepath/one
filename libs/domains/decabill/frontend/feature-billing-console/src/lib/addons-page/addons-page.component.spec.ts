import { TestBed } from '@angular/core/testing';
import {
  AddonsFacade,
  AddonsService,
  MetersFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  type AddonResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { toggleChildAddon, toggleMandatoryChildAddon } from '../shared/child-addons-picker/child-addon-selection';

import { AddonsPageComponent } from './addons-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

jest.mock('../monaco-editor-wrapper/monaco-editor-wrapper.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-monaco-editor-wrapper', standalone: true, template: '' })
  class MonacoEditorWrapperComponent {}

  return { MonacoEditorWrapperComponent };
});

const addon = (id: string, isActive = true): AddonResponse =>
  ({
    id,
    key: `addon_${id}`,
    name: `Addon ${id}`,
    implementationType: 'module',
    basePrice: '5',
    priceIntervalType: 'month',
    priceIntervalValue: 1,
    compatibleProviders: ['hetzner'],
    isActive,
  }) as unknown as AddonResponse;

describe('AddonsPageComponent (data list)', () => {
  let service: {
    updateAddon: jest.Mock;
    deleteAddon: jest.Mock;
    getAddon: jest.Mock;
    listAddonMeters: jest.Mock;
    listAddonModules: jest.Mock;
  };
  let facade: Record<string, jest.Mock>;
  let component: AddonsPageComponent;

  beforeEach(() => {
    service = {
      updateAddon: jest.fn(),
      deleteAddon: jest.fn(),
      getAddon: jest.fn(),
      listAddonMeters: jest.fn(() => of([])),
      listAddonModules: jest.fn(() =>
        of([
          { key: 'stack', displayName: 'Stack', meters: [], childAddons: [{ addonKey: 'addon_a2', mandatory: true }] },
        ]),
      ),
    };
    facade = {
      getAddons$: jest.fn(() => of([addon('a1'), addon('a2'), addon('a3', false)])),
      getActiveAddons$: jest.fn(() => of([addon('a1'), addon('a2'), addon('a4')])),
      getAddonsLoading$: jest.fn(() => of(false)),
      getAddonsLoadingAny$: jest.fn(() => of(false)),
      getAddonsCreating$: jest.fn(() => of(false)),
      getAddonsUpdating$: jest.fn(() => of(false)),
      getAddonsDeleting$: jest.fn(() => of(false)),
      getAddonsError$: jest.fn(() => of(null)),
      loadAddons: jest.fn(),
      createAddon: jest.fn(),
      updateAddon: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AddonsFacade, useValue: facade },
        { provide: AddonsService, useValue: service },
        { provide: MetersFacade, useValue: { getActiveMeters$: () => of([]), loadMeters: jest.fn() } },
        {
          provide: ServiceTypesFacade,
          useValue: {
            getProviderDetails$: () => of([{ id: 'hetzner', displayName: 'Hetzner Cloud', supportsAddons: true }]),
            loadProviderDetails: jest.fn(),
          },
        },
        {
          provide: ServiceTypesService,
          useValue: {
            getProviderDetails: () =>
              of([
                { id: 'hetzner', displayName: 'Hetzner Cloud', supportsOsImageSelection: true },
                { id: 'digital-ocean', displayName: 'DigitalOcean', supportsOsImageSelection: true },
              ]),
            getProviderOsImages: (providerId: string) =>
              of(
                (providerId === 'hetzner' ? ['ubuntu-24.04'] : ['ubuntu-24.04', 'debian-12']).map((id) => ({
                  id,
                  providerImage: id,
                  distribution: id.split('-')[0],
                  version: id.split('-')[1],
                  label: id,
                  architectures: [],
                })),
              ),
          },
        },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AddonsPageComponent());
  });

  it('shows State + name columns, readable price / providers and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.formatPrice(addon('a1'))).toBe('€5.00 / Monthly');
    expect(component.compatibleProvidersLabel(addon('a1'))).toBe('Hetzner Cloud');
  });

  it('maps providers to multi-select options and keeps the selection payload (DB-08 a)', () => {
    const options = component.addonProviderOptions([{ id: 'hetzner', displayName: 'Hetzner Cloud' }] as never);

    expect(options).toEqual([
      {
        value: 'hetzner',
        label: component.providerOptionLabel({ id: 'hetzner', displayName: 'Hetzner Cloud' } as never),
      },
    ]);
  });

  it('bulk Activate updates only inactive addons; bulk Delete reports per-item results (incl. denied)', async () => {
    service.updateAddon.mockReturnValue(of({}));
    component.selected.set(['a1', 'a3']);
    await component.setActiveSelected(true);
    expect(service.updateAddon).toHaveBeenCalledTimes(1);
    expect(service.updateAddon).toHaveBeenCalledWith('a3', { isActive: true });

    service.deleteAddon.mockImplementation((id: string) =>
      id === 'a2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.selected.set(['a1', 'a2']);
    await component.deleteSelected();
    expect(service.deleteAddon).toHaveBeenCalledTimes(2);
    expect(component.bulkResult()?.message).toContain('1 done');
    expect(component.bulkResult()?.message).toContain('1 not allowed');
    expect(facade['loadAddons']).toHaveBeenCalled();
  });

  it('keeps integrated add-ons: no Delete action, skipped by bulk Deactivate and Delete', async () => {
    facade['getAddons$'].mockReturnValue(of([{ ...addon('a1'), integrated: true }, addon('a2')]));
    component = TestBed.runInInjectionContext(() => new AddonsPageComponent());
    const [integrated, regular] = component.addons();

    expect(component.rowMenu(integrated).map((item) => item.id)).not.toContain('delete');
    expect(component.rowMenu(regular).map((item) => item.id)).toContain('delete');

    service.updateAddon.mockReturnValue(of({}));
    service.deleteAddon.mockReturnValue(of(undefined));
    component.selected.set(['a1', 'a2']);
    expect(component.selectedRemovableAddons().map((entry) => entry.id)).toEqual(['a2']);

    await component.setActiveSelected(false);
    expect(service.updateAddon).toHaveBeenCalledTimes(1);
    expect(service.updateAddon).toHaveBeenCalledWith('a2', { isActive: false });

    component.selected.set(['a1', 'a2']);
    await component.deleteSelected();
    expect(service.deleteAddon).toHaveBeenCalledTimes(1);
    expect(service.deleteAddon).toHaveBeenCalledWith('a2');
  });

  it('shows non-EUR add-ons in their own currency in the list', () => {
    const chf = { ...addon('a4'), baseCurrency: 'CHF', baseCurrencyBasePrice: '9', basePrice: '10' } as AddonResponse;

    expect(component.formatPrice(chf)).toContain('9.00');
    expect(component.formatPrice(chf)).toContain('CHF');
  });

  it('sends the base currency and leaves it out of the explicit prices on create', () => {
    component.createForm = {
      ...component.createForm,
      key: 'backup',
      name: 'Backup',
      moduleKey: 'backup',
      basePrice: '9',
      prices: [
        { currency: 'CHF', amount: '8' },
        { currency: 'EUR', amount: '10' },
      ],
    };
    component.setAddonBaseCurrency(component.createForm, 'chf');
    component.onSubmitCreate();

    expect(facade['createAddon']).toHaveBeenCalledWith(
      expect.objectContaining({ basePrice: '9', baseCurrency: 'CHF', prices: [{ currency: 'EUR', amount: 10 }] }),
    );
  });

  it('sends the compatible operating systems and previews the images of the compatible providers', () => {
    component.openCreateModal();
    component.createForm = {
      ...component.createForm,
      key: 'backup',
      name: 'Backup',
      moduleKey: 'backup',
      compatibleOsImagesText: 'ubuntu-*',
    };

    expect(component.osImageCatalogFor(component.createForm).map((image) => image.id)).toEqual([
      'ubuntu-24.04',
      'debian-12',
    ]);
    component.createForm.compatibleProviders = ['hetzner'];
    expect(component.osImageCatalogFor(component.createForm).map((image) => image.id)).toEqual(['ubuntu-24.04']);

    component.onSubmitCreate();
    expect(facade['createAddon']).toHaveBeenCalledWith(expect.objectContaining({ compatibleOsImages: ['ubuntu-*'] }));
  });

  it('prefills the edit form with the entered base currency price and sends it back', () => {
    jest.useFakeTimers();

    try {
      service.getAddon.mockReturnValue(
        of({
          ...addon('a1'),
          configSchema: {},
          moduleKey: 'backup',
          basePrice: '10.00',
          baseCurrency: 'CHF',
          baseCurrencyBasePrice: '9.00',
          prices: [],
        }),
      );
      component.openEditModal(addon('a1'));

      expect(component.editForm.baseCurrency).toBe('CHF');
      expect(component.editForm.basePrice).toBe('9.00');

      component.onSubmitEdit();
      expect(facade['updateAddon']).toHaveBeenCalledWith(
        'a1',
        expect.objectContaining({ basePrice: '9.00', baseCurrency: 'CHF' }),
      );
      jest.clearAllTimers();
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers the other active addons as children and sends the child selection on create', () => {
    component.createForm = { ...component.createForm, key: 'addon_a1', name: 'Backup', moduleKey: 'backup' };

    expect(component.childAddonCandidates(component.createForm, 'create').map((entry) => entry.id)).toEqual([
      'a2',
      'a4',
    ]);

    component.createForm.childAddons = toggleMandatoryChildAddon(component.createForm.childAddons, 'a2', true);
    component.createForm.childAddons = toggleChildAddon(component.createForm.childAddons, 'a4', true);
    component.createForm.childAddons = toggleChildAddon(component.createForm.childAddons, 'a2', false);
    component.onSubmitCreate();

    expect(facade['createAddon']).toHaveBeenCalledWith(
      expect.objectContaining({ childAddonIds: ['a4'], mandatoryChildAddonIds: [] }),
    );
  });

  it('shows children declared by the selected module locked and leaves them out of the create payload', () => {
    component.ngOnInit();
    component.createForm = { ...component.createForm, key: 'stack_addon', name: 'Stack', moduleKey: 'stack' };

    expect(component.declaredChildAddonsFor(component.createForm, 'create')).toEqual([
      { addonId: 'a2', mandatory: true, declared: true },
    ]);

    component.createForm.childAddons = { childAddonIds: ['a2', 'a4'], mandatoryChildAddonIds: ['a2', 'a4'] };
    component.onSubmitCreate();

    expect(facade['createAddon']).toHaveBeenCalledWith(
      expect.objectContaining({ childAddonIds: ['a4'], mandatoryChildAddonIds: ['a4'] }),
    );
  });

  it('prefills the child addons on edit without the declared ones and sends them back', () => {
    jest.useFakeTimers();

    try {
      service.getAddon.mockReturnValue(
        of({
          ...addon('a1'),
          configSchema: {},
          moduleKey: 'backup',
          prices: [],
          childAddonIds: ['a2', 'a4'],
          mandatoryChildAddonIds: ['a2'],
          declaredChildAddons: [{ addonId: 'a4', mandatory: false, declared: true }],
        }),
      );
      component.openEditModal(addon('a1'));

      expect(component.editForm.childAddons).toEqual({ childAddonIds: ['a2'], mandatoryChildAddonIds: ['a2'] });
      expect(component.declaredChildAddonsFor(component.editForm, 'edit')).toEqual([
        { addonId: 'a4', mandatory: false, declared: true },
      ]);
      expect(component.childAddonCandidates(component.editForm, 'edit').map((entry) => entry.id)).toEqual(['a2', 'a4']);

      component.onSubmitEdit();
      expect(facade['updateAddon']).toHaveBeenCalledWith(
        'a1',
        expect.objectContaining({ childAddonIds: ['a2'], mandatoryChildAddonIds: ['a2'] }),
      );
      jest.clearAllTimers();
    } finally {
      jest.useRealTimers();
    }
  });
});
