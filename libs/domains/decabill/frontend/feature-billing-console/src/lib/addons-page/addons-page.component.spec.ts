import { TestBed } from '@angular/core/testing';
import {
  AddonsFacade,
  AddonsService,
  MetersFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  type AddonResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { toggleChildAddon, toggleMandatoryChildAddon } from '../shared/child-addons-picker/child-addon-selection';
import { isMeterDraftRow } from '../shared/meter-attachments/meter-attachments';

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
    listAddons: jest.Mock;
    updateAddon: jest.Mock;
    deleteAddon: jest.Mock;
    getAddon: jest.Mock;
    listAddonMeters: jest.Mock;
    listAddonModules: jest.Mock;
    attachAddonMeter: jest.Mock;
    updateAddonMeter: jest.Mock;
    detachAddonMeter: jest.Mock;
  };
  let facade: Record<string, jest.Mock>;
  let component: AddonsPageComponent;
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
      listAddons: jest.fn(() => of([addon('a1'), addon('a2'), addon('a3', false)])),
      updateAddon: jest.fn(),
      deleteAddon: jest.fn(),
      getAddon: jest.fn(),
      listAddonMeters: jest.fn(() => of([])),
      attachAddonMeter: jest.fn(() => of({})),
      updateAddonMeter: jest.fn(() => of({})),
      detachAddonMeter: jest.fn(() => of(undefined)),
      listAddonModules: jest.fn(() =>
        of([
          { key: 'stack', displayName: 'Stack', meters: [], childAddons: [{ addonKey: 'addon_a2', mandatory: true }] },
        ]),
      ),
    };
    facade = {
      getActiveAddons$: jest.fn(() => of([addon('a1'), addon('a2'), addon('a4')])),
      getAddonsLoadingAny$: jest.fn(() => of(false)),
      getAddonsCreating$: jest.fn(() => creating$),
      getAddonsUpdating$: jest.fn(() => of(false)),
      getAddonsDeleting$: jest.fn(() => deleting$),
      getAddonsError$: jest.fn(() => of(null)),
      getAddonsMutationError$: jest.fn(() => mutationError$),
      loadAddons: jest.fn(),
      createAddon: jest.fn(),
      updateAddon: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AddonsFacade, useValue: facade },
        { provide: AddonsService, useValue: service },
        { provide: NotifyService, useValue: notify },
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
    TestBed.tick();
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
    expect(notify.result).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/1 done.*1 not allowed/) }),
    );
    // The shown page is reloaded (not the full list).
    expect(service.listAddons).toHaveBeenLastCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(facade['loadAddons']).not.toHaveBeenCalled();
  });

  it('toasts a failed delete (load errors stay in the table) and a successful create', () => {
    component.ngOnInit();

    deleting$.next(true);
    mutationError$.next('Add-on is in use');
    deleting$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Add-on is in use');

    mutationError$.next(null);
    creating$.next(true);
    creating$.next(false);
    expect(notify.success).toHaveBeenCalledWith('Add-on created.');
  });

  it('loads only the shown page (limit page size + 1 for hasNext) and passes the search to the API', async () => {
    expect(service.listAddons).toHaveBeenCalledTimes(1);
    expect(service.listAddons).toHaveBeenCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(component.list.hasNext()).toBe(false);
    expect(facade['loadAddons']).not.toHaveBeenCalled();

    service.listAddons.mockReturnValue(of(Array.from({ length: 11 }, (_, index) => addon(`p${index}`))));
    component.list.pageSize.set(10);
    component.list.page.set(3);
    TestBed.tick();

    expect(service.listAddons).toHaveBeenLastCalledWith({ search: undefined, limit: 11, offset: 20 });
    expect(component.addons()).toHaveLength(10);
    expect(component.list.hasNext()).toBe(true);

    component.list.search.set(' backup ');
    component.list.page.set(1); // the table resets the page on a new search
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 350)); // search debounce
    TestBed.tick();

    expect(service.listAddons).toHaveBeenLastCalledWith({ search: 'backup', limit: 11, offset: 0 });
  });

  it('falls back to the previous page when a reload finds the current page empty', () => {
    component.list.page.set(2);
    TestBed.tick();
    service.listAddons.mockReturnValueOnce(of([]));

    component.onRefresh();
    TestBed.tick();

    expect(component.list.page()).toBe(1);
    expect(service.listAddons).toHaveBeenLastCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(component.addons()).toHaveLength(3);
  });

  it('loads the full add-on list for the child add-on picker only when a form opens', () => {
    expect(facade['loadAddons']).not.toHaveBeenCalled();

    component.openCreateModal();

    expect(facade['loadAddons']).toHaveBeenCalledWith();
  });

  it('keeps integrated add-ons: no Delete action, skipped by bulk Deactivate and Delete', async () => {
    service.listAddons.mockReturnValue(of([{ ...addon('a1'), integrated: true }, addon('a2')]));
    component = TestBed.runInInjectionContext(() => new AddonsPageComponent());
    TestBed.tick();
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
  describe('usage meters (saved with the modal)', () => {
    const catalogMeter = (id: string) =>
      ({
        id,
        key: `meter_${id}`,
        name: `Meter ${id}`,
        aggregator: 'sum',
        defaultUnitPriceNet: 0.5,
        defaultIncludedUsage: 0,
        isActive: true,
      }) as never;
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
      source: 'manual',
      required: false,
      ...extra,
    });

    function openEdit(): void {
      service.getAddon.mockReturnValue(of({ ...addon('a1'), configSchema: {}, moduleKey: 'backup', prices: [] }));
      service.listAddonMeters.mockReturnValue(
        of([attached('m1'), attached('m2'), attached('m3', { required: true, source: 'module' })]),
      );
      component.openEditModal(addon('a1'));
    }

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
    });

    it('adds a picked draft meter as a local row without calling the API', () => {
      openEdit();
      component.openMeterDraft('edit');
      expect(component.meterRowsFor('edit').some((row) => isMeterDraftRow(row))).toBe(true);

      component.pickDraftMeter('edit', 'm4', [catalogMeter('m4')]);

      const rows = component.meterRowsFor('edit');

      expect(rows.some((row) => isMeterDraftRow(row))).toBe(false);
      expect(rows.map((row) => (isMeterDraftRow(row) ? 'draft' : row.meterId))).toEqual(['m1', 'm2', 'm3', 'm4']);
      expect(service.attachAddonMeter).not.toHaveBeenCalled();
      expect(service.updateAddonMeter).not.toHaveBeenCalled();
    });

    it('edits overrides in the working copy and toggles the row fields with the pencil', () => {
      openEdit();

      const meter = component.editAttachedMeters[0];

      expect(component.isMeterRowOpen('edit', meter)).toBe(false);
      component.toggleMeterRow('edit', meter);
      expect(component.isMeterRowOpen('edit', meter)).toBe(true);

      component.setMeterEdit('edit', meter, 'price', '0.8');
      component.setMeterEdit('edit', meter, 'included', '100');

      expect(meter).toEqual(
        expect.objectContaining({
          unitPriceNetOverride: 0.8,
          effectiveUnitPriceNet: 0.8,
          includedUsageOverride: 100,
          effectiveIncludedUsage: 100,
        }),
      );
      expect(component.meterEditValue('edit', meter, 'price')).toBe('0.8');
      expect(service.updateAddonMeter).not.toHaveBeenCalled();

      component.toggleMeterRow('edit', meter);
      expect(component.isMeterRowOpen('edit', meter)).toBe(false);
      // Collapsing keeps the edit.
      expect(meter.unitPriceNetOverride).toBe(0.8);
    });

    it('keeps required meters and discards a draft with the trash', () => {
      openEdit();
      component.removeMeterRow('edit', 2);
      expect(component.editAttachedMeters.map((meter) => meter.meterId)).toEqual(['m1', 'm2', 'm3']);

      component.openMeterDraft('edit');
      component.removeMeterRow('edit', 3);
      expect(component.meterDraftOpen['edit']).toBe(false);
    });

    it('sends detach, attach and update on Save, then saves the add-on and reloads the meters', () => {
      openEdit();
      service.listAddonMeters.mockClear();

      component.removeMeterRow('edit', 1);
      component.pickDraftMeter('edit', 'm4', [catalogMeter('m4')]);
      component.setMeterEdit('edit', component.editAttachedMeters[2], 'price', '1.5');
      component.setMeterPrices('edit', component.editAttachedMeters[2], [{ currency: 'CHF', amount: '1.4' }]);
      component.setMeterEdit('edit', component.editAttachedMeters[0], 'included', '25');

      component.onSubmitEdit();

      expect(service.detachAddonMeter).toHaveBeenCalledTimes(1);
      expect(service.detachAddonMeter).toHaveBeenCalledWith('a1', 'm2');
      expect(service.attachAddonMeter).toHaveBeenCalledTimes(1);
      expect(service.attachAddonMeter).toHaveBeenCalledWith('a1', {
        meterId: 'm4',
        unitPriceNet: 1.5,
        includedUsage: undefined,
        prices: [{ currency: 'CHF', amount: 1.4 }],
      });
      expect(service.updateAddonMeter).toHaveBeenCalledTimes(1);
      expect(service.updateAddonMeter).toHaveBeenCalledWith('a1', 'm1', {
        unitPriceNet: null,
        includedUsage: 25,
        prices: undefined,
        customerCloudUnitPriceNet: null,
        customerCloudIncludedUsage: null,
        customerCloudPrices: undefined,
      });
      expect(facade['updateAddon']).toHaveBeenCalledWith('a1', expect.anything());
      expect(service.listAddonMeters).toHaveBeenCalledWith('a1');
    });

    it('saves without meter calls when nothing changed', () => {
      openEdit();
      component.onSubmitEdit();
      expect(service.attachAddonMeter).not.toHaveBeenCalled();
      expect(service.updateAddonMeter).not.toHaveBeenCalled();
      expect(service.detachAddonMeter).not.toHaveBeenCalled();
      expect(facade['updateAddon']).toHaveBeenCalled();
    });

    it('shows a meter error and does not save the add-on when a meter call fails', () => {
      openEdit();
      service.detachAddonMeter.mockReturnValue(throwError(() => ({ error: { message: 'Meter in use' } })));
      component.removeMeterRow('edit', 0);

      component.onSubmitEdit();

      expect(component.addonMeterAttachError).toBe('Meter in use');
      expect(facade['updateAddon']).not.toHaveBeenCalled();
      expect(component.addonMeterSaving).toBe(false);
    });

    it('drops unsaved meter changes when the modal is reopened', () => {
      openEdit();
      component.removeMeterRow('edit', 0);
      openEdit();
      expect(component.editAttachedMeters.map((meter) => meter.meterId)).toEqual(['m1', 'm2', 'm3']);
    });
  });
});
