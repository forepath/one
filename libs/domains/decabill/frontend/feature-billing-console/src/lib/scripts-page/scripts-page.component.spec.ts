import { TestBed } from '@angular/core/testing';
import {
  AddonsFacade,
  ScriptsFacade,
  ScriptsService,
  ServiceTypesService,
  type AddonResponse,
  type ScriptResponse,
  type IntegratedStackChildAddons,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { ScriptsPageComponent } from './scripts-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

jest.mock('../monaco-editor-wrapper/monaco-editor-wrapper.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-monaco-editor-wrapper', standalone: true, template: '' })
  class MonacoEditorWrapperComponent {}

  return { MonacoEditorWrapperComponent };
});

const config = (id: string, isActive = true): ScriptResponse =>
  ({
    id,
    key: `cfg_${id}`,
    name: `Config ${id}`,
    provisioningMode: 'simple',
    dockerImage: 'nginx',
    isActive,
  }) as unknown as ScriptResponse;
const addon = (id: string): AddonResponse =>
  ({ id, key: `addon_${id}`, name: `Addon ${id}`, isActive: true }) as unknown as AddonResponse;
const stack = (key: string, overrides: Partial<IntegratedStackChildAddons> = {}): IntegratedStackChildAddons => ({
  key,
  displayName: `Stack ${key}`,
  external: false,
  editable: true,
  childAddonIds: [],
  mandatoryChildAddonIds: [],
  declaredChildAddons: [],
  ...overrides,
});

describe('ScriptsPageComponent (data list)', () => {
  let service: {
    updateScript: jest.Mock;
    deleteScript: jest.Mock;
    getScript: jest.Mock;
    listIntegratedStacks: jest.Mock;
    updateIntegratedStackChildAddons: jest.Mock;
  };
  let facade: Record<string, jest.Mock>;
  let addonsFacade: { getActiveAddons$: jest.Mock; loadAddons: jest.Mock };
  let serviceTypesService: { getProviderDetails: jest.Mock; getProviderOsImages: jest.Mock };
  let component: ScriptsPageComponent;

  beforeEach(() => {
    serviceTypesService = {
      getProviderDetails: jest.fn(() =>
        of([
          { id: 'hetzner', displayName: 'Hetzner', supportsOsImageSelection: true },
          { id: 'manual', displayName: 'Manual' },
        ]),
      ),
      getProviderOsImages: jest.fn(() =>
        of([
          {
            id: 'ubuntu-24.04',
            providerImage: 'ubuntu-24.04',
            distribution: 'ubuntu',
            version: '24.04',
            label: 'Ubuntu 24.04',
            architectures: [],
          },
        ]),
      ),
    };
    service = {
      updateScript: jest.fn(),
      deleteScript: jest.fn(),
      getScript: jest.fn(),
      listIntegratedStacks: jest.fn(() => of([])),
      updateIntegratedStackChildAddons: jest.fn(),
    };
    addonsFacade = {
      getActiveAddons$: jest.fn(() => of([addon('a1'), addon('a2'), addon('a3')])),
      loadAddons: jest.fn(),
    };
    facade = {
      getScripts$: jest.fn(() => of([config('c1'), config('c2'), config('c3', false)])),
      getScriptsLoading$: jest.fn(() => of(false)),
      getScriptsLoadingAny$: jest.fn(() => of(false)),
      getScriptsCreating$: jest.fn(() => of(false)),
      getScriptsUpdating$: jest.fn(() => of(false)),
      getScriptsDeleting$: jest.fn(() => of(false)),
      getScriptsError$: jest.fn(() => of(null)),
      loadScripts: jest.fn(),
      createScript: jest.fn(),
      updateScript: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ScriptsFacade, useValue: facade },
        { provide: ScriptsService, useValue: service },
        { provide: AddonsFacade, useValue: addonsFacade },
        { provide: ServiceTypesService, useValue: serviceTypesService },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ScriptsPageComponent());
  });

  it('shows State + name columns with a readable mode and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.provisioningModeLabel('compose-template')).toBe('Docker Compose template');
  });

  it('bulk Deactivate / Delete fan out per config with per-item results (incl. denied)', async () => {
    service.updateScript.mockReturnValue(of({}));
    component.selected.set(['c1', 'c3']);
    await component.setActiveSelected(false);
    expect(service.updateScript).toHaveBeenCalledTimes(1);
    expect(service.updateScript).toHaveBeenCalledWith('c1', { isActive: false });

    service.deleteScript.mockImplementation((id: string) =>
      id === 'c2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.selected.set(['c1', 'c2']);
    await component.deleteSelected();
    expect(service.deleteScript).toHaveBeenCalledTimes(2);
    expect(component.bulkResult()?.message).toContain('1 not allowed');
    expect(facade['loadScripts']).toHaveBeenCalled();
  });

  it('sends the child addon selection on create', () => {
    component.createForm = {
      ...component.createForm,
      key: 'web',
      name: 'Web',
      dockerImage: 'nginx',
      childAddons: { childAddonIds: ['a1', 'a2'], mandatoryChildAddonIds: ['a2'] },
    };
    component.onSubmitCreate();

    expect(facade['createScript']).toHaveBeenCalledWith(
      expect.objectContaining({ childAddonIds: ['a1', 'a2'], mandatoryChildAddonIds: ['a2'] }),
    );
  });

  it('validates and sends the compatible operating systems; loads the known images once', () => {
    component.openCreateModal();
    component.openCreateModal();

    expect(serviceTypesService.getProviderOsImages).toHaveBeenCalledTimes(1);
    expect(serviceTypesService.getProviderOsImages).toHaveBeenCalledWith('hetzner');
    expect(component.osImageCatalog().map((image) => image.id)).toEqual(['ubuntu-24.04']);

    component.createForm = {
      ...component.createForm,
      key: 'web',
      name: 'Web',
      dockerImage: 'nginx',
      compatibleOsImagesText: 'ubuntu>=lts',
    };
    component.onSubmitCreate();
    expect(facade['createScript']).not.toHaveBeenCalled();

    component.createForm.compatibleOsImagesText = 'Ubuntu>=24.04, debian-*';
    component.onSubmitCreate();
    expect(facade['createScript']).toHaveBeenCalledWith(
      expect.objectContaining({ compatibleOsImages: ['ubuntu>=24.04', 'debian-*'] }),
    );
    expect(component.columns.find((column) => column.id === 'osImages')?.value?.(config('c1'))).toBe(
      'All operating systems',
    );
  });

  it('prefills the edit form without declared children and leaves them out of the update', () => {
    jest.useFakeTimers();

    try {
      service.getScript.mockReturnValue(
        of({
          ...config('c1'),
          environmentVariables: [],
          childAddonIds: ['a1', 'a3'],
          mandatoryChildAddonIds: ['a1', 'a3'],
          declaredChildAddons: [{ addonId: 'a3', mandatory: true, declared: true }],
        }),
      );
      component.openEditModal(config('c1'));

      expect(component.editForm.childAddons).toEqual({ childAddonIds: ['a1'], mandatoryChildAddonIds: ['a1'] });
      expect(component.editForm.declaredChildAddons).toEqual([{ addonId: 'a3', mandatory: true, declared: true }]);

      component.editForm.childAddons = { childAddonIds: ['a1', 'a2', 'a3'], mandatoryChildAddonIds: ['a3'] };
      component.onSubmitEdit();

      expect(facade['updateScript']).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ childAddonIds: ['a1', 'a2'], mandatoryChildAddonIds: [] }),
      );
      jest.clearAllTimers();
    } finally {
      jest.useRealTimers();
    }
  });

  it('saves the child addons of an editable integrated stack without its declared children', () => {
    service.listIntegratedStacks.mockReturnValue(
      of([
        stack('agenstra-controller', {
          childAddonIds: ['a1'],
          declaredChildAddons: [{ addonId: 'a3', mandatory: false, declared: true }],
        }),
      ]),
    );
    component.loadIntegratedStacks();

    expect(component.integratedStackSelection('agenstra-controller')).toEqual({
      childAddonIds: ['a1'],
      mandatoryChildAddonIds: [],
    });

    component.setIntegratedStackSelection('agenstra-controller', {
      childAddonIds: ['a1', 'a2', 'a3'],
      mandatoryChildAddonIds: ['a2'],
    });
    service.updateIntegratedStackChildAddons.mockReturnValue(
      of(
        stack('agenstra-controller', {
          childAddonIds: ['a1', 'a2'],
          mandatoryChildAddonIds: ['a2'],
          declaredChildAddons: [{ addonId: 'a3', mandatory: false, declared: true }],
        }),
      ),
    );
    component.saveIntegratedStack(component.integratedStacks()[0]);

    expect(service.updateIntegratedStackChildAddons).toHaveBeenCalledWith('agenstra-controller', {
      childAddonIds: ['a1', 'a2'],
      mandatoryChildAddonIds: ['a2'],
    });
    expect(component.integratedStacks()[0].childAddonIds).toEqual(['a1', 'a2']);
    expect(component.integratedStackResult()?.tone).toBe('success');
    expect(component.savingIntegratedStackKey()).toBeNull();
  });

  it('reports a failed integrated stack save', () => {
    service.listIntegratedStacks.mockReturnValue(of([stack('decabill-billing')]));
    component.loadIntegratedStacks();
    service.updateIntegratedStackChildAddons.mockReturnValue(
      throwError(() => ({ status: 400, error: { message: 'Unknown addon' } })),
    );
    component.saveIntegratedStack(component.integratedStacks()[0]);

    expect(component.integratedStackResult()).toEqual({ tone: 'danger', message: 'Unknown addon' });
    expect(component.savingIntegratedStackKey()).toBeNull();
  });

  it('never saves a non-editable stack and shows only its declared children', () => {
    const external = stack('external-stack', {
      external: true,
      editable: false,
      declaredChildAddons: [{ addonId: 'a2', mandatory: true, declared: true }],
    });

    service.listIntegratedStacks.mockReturnValue(of([external]));
    component.loadIntegratedStacks();
    component.saveIntegratedStack(external);

    expect(service.updateIntegratedStackChildAddons).not.toHaveBeenCalled();
    expect(component.integratedStackAddons(external).map((entry) => entry.id)).toEqual(['a2']);
    expect(component.integratedStackAddons(stack('agenstra-manager')).map((entry) => entry.id)).toEqual([
      'a1',
      'a2',
      'a3',
    ]);
  });
});
