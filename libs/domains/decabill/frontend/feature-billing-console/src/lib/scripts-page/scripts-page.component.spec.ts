import { TestBed } from '@angular/core/testing';
import {
  AddonsFacade,
  ScriptsFacade,
  ScriptsService,
  ServiceTypesService,
  type AddonResponse,
  type ScriptResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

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
/** Integrated script of an integrated stack (provisioning mode `module`). */
const integrated = (moduleKey: string, overrides: Partial<ScriptResponse> = {}): ScriptResponse =>
  ({
    id: `int-${moduleKey}`,
    key: moduleKey,
    name: `Stack ${moduleKey}`,
    provisioningMode: 'module',
    isActive: true,
    integrated: true,
    moduleKey,
    moduleAvailable: true,
    childAddonsEditable: true,
    environmentVariables: [],
    childAddonIds: [],
    mandatoryChildAddonIds: [],
    declaredChildAddons: [],
    compatibleOsImages: ['ubuntu>=22.04'],
    ...overrides,
  }) as unknown as ScriptResponse;

describe('ScriptsPageComponent (data list)', () => {
  let service: {
    listScripts: jest.Mock;
    updateScript: jest.Mock;
    deleteScript: jest.Mock;
    getScript: jest.Mock;
  };
  let facade: Record<string, jest.Mock>;
  let addonsFacade: { getActiveAddons$: jest.Mock; loadAddons: jest.Mock };
  let serviceTypesService: { getProviderDetails: jest.Mock; getProviderOsImages: jest.Mock };
  let component: ScriptsPageComponent;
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
      listScripts: jest.fn(() =>
        of([config('c1'), config('c2'), config('c3', false), integrated('agenstra-controller')]),
      ),
      updateScript: jest.fn(),
      deleteScript: jest.fn(),
      getScript: jest.fn(),
    };
    addonsFacade = {
      getActiveAddons$: jest.fn(() => of([addon('a1'), addon('a2'), addon('a3')])),
      loadAddons: jest.fn(),
    };
    facade = {
      getScriptsLoadingAny$: jest.fn(() => of(false)),
      getScriptsCreating$: jest.fn(() => creating$),
      getScriptsUpdating$: jest.fn(() => of(false)),
      getScriptsDeleting$: jest.fn(() => deleting$),
      getScriptsError$: jest.fn(() => of(null)),
      getScriptsMutationError$: jest.fn(() => mutationError$),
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
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ScriptsPageComponent());
    TestBed.tick();
  });

  it('loads only the shown page of scripts and the full add-on list for the child add-on picker', () => {
    component.ngOnInit();

    expect(service.listScripts).toHaveBeenCalledTimes(1);
    expect(service.listScripts).toHaveBeenCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(component.list.hasNext()).toBe(false);
    expect(facade['loadScripts']).not.toHaveBeenCalled();
    expect(addonsFacade.loadAddons).toHaveBeenCalledWith();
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
    expect(notify.result).toHaveBeenLastCalledWith(
      expect.objectContaining({ tone: 'warning', message: expect.stringContaining('1 not allowed') }),
    );
    // Each bulk run reloads the shown page (initial load + two reloads).
    expect(service.listScripts).toHaveBeenCalledTimes(3);
    expect(facade['loadScripts']).not.toHaveBeenCalled();
  });

  it('toasts a failed delete (load errors stay in the table) and a successful create', () => {
    component.ngOnInit();

    deleting$.next(true);
    mutationError$.next('Script is in use');
    deleting$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Script is in use');

    mutationError$.next(null);
    creating$.next(true);
    creating$.next(false);
    expect(notify.success).toHaveBeenCalledWith('Script created.');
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

  it('lists integrated scripts in the same list as "Module (integrated)" without image or Delete', () => {
    const row = integrated('agenstra-controller');
    const mode = component.columns.find((column) => column.id === 'mode');
    const image = component.columns.find((column) => column.id === 'image');

    expect(component.scripts().map((entry) => entry.id)).toContain('int-agenstra-controller');
    expect(mode?.value?.(row)).toBe('Module (integrated)');
    expect(mode?.value?.(integrated('gone', { moduleAvailable: false }))).toBe('Module (integrated, not available)');
    expect(image?.value?.(row)).toBe('');
    expect(component.rowMenu(row).map((item) => item.id)).toEqual(['edit', 'copy-id']);
    expect(component.rowMenu(config('c1')).map((item) => item.id)).toEqual(['edit', 'delete', 'copy-id']);
  });

  it('skips integrated scripts in bulk Activate, Deactivate and Delete', async () => {
    service.updateScript.mockReturnValue(of({}));
    service.deleteScript.mockReturnValue(of(undefined));
    component.selected.set(['c1', 'int-agenstra-controller']);

    expect(component.selectedRemovableConfigs().map((entry) => entry.id)).toEqual(['c1']);

    await component.setActiveSelected(false);
    component.selected.set(['c1', 'int-agenstra-controller']);
    await component.deleteSelected();

    expect(service.updateScript).toHaveBeenCalledTimes(1);
    expect(service.updateScript).toHaveBeenCalledWith('c1', { isActive: false });
    expect(service.deleteScript).toHaveBeenCalledTimes(1);
    expect(service.deleteScript).toHaveBeenCalledWith('c1');
  });

  it('edits an integrated script: only name, description and child addons (declared ones left out)', () => {
    jest.useFakeTimers();

    try {
      service.getScript.mockReturnValue(
        of(
          integrated('agenstra-controller', {
            childAddonIds: ['a1', 'a3'],
            declaredChildAddons: [{ addonId: 'a3', mandatory: false, declared: true }],
          }),
        ),
      );
      component.openEditModal(integrated('agenstra-controller'));

      expect(component.editForm.integrated).toBe(true);
      expect(component.editForm.moduleKey).toBe('agenstra-controller');
      // The stack's list fills the (disabled) compatible operating systems field.
      expect(component.editForm.compatibleOsImagesText).toBe('ubuntu>=22.04');
      expect(component.editChildAddonOptions().map((entry) => entry.id)).toEqual(['a1', 'a2', 'a3']);

      component.editForm.name = ' AI Platform ';
      component.editForm.childAddons = { childAddonIds: ['a1', 'a2', 'a3'], mandatoryChildAddonIds: ['a2'] };
      component.onSubmitEdit();

      expect(facade['updateScript']).toHaveBeenCalledWith('int-agenstra-controller', {
        name: 'AI Platform',
        description: '',
        childAddonIds: ['a1', 'a2'],
        mandatoryChildAddonIds: ['a2'],
      });
      jest.clearAllTimers();
    } finally {
      jest.useRealTimers();
    }
  });

  it('never sends child addons of a stack that declares them and offers only the declared ones', () => {
    jest.useFakeTimers();

    try {
      service.getScript.mockReturnValue(
        of(
          integrated('external-stack', {
            external: true,
            childAddonsEditable: false,
            declaredChildAddons: [{ addonId: 'a2', mandatory: true, declared: true }],
          }),
        ),
      );
      component.openEditModal(integrated('external-stack'));

      expect(component.editChildAddonOptions().map((entry) => entry.id)).toEqual(['a2']);

      component.onSubmitEdit();

      expect(facade['updateScript']).toHaveBeenCalledWith('int-external-stack', {
        name: 'Stack external-stack',
        description: '',
      });
      jest.clearAllTimers();
    } finally {
      jest.useRealTimers();
    }
  });

  it('never deletes an integrated script from the confirm dialog', () => {
    facade['deleteScript'] = jest.fn();
    component.configToDelete = integrated('agenstra-controller');
    component.confirmDelete();

    expect(facade['deleteScript']).not.toHaveBeenCalled();
  });
});
