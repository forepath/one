import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { ALERTS_ADMIN_ROUTE_DATA_KEY } from '../alert-manager.constants';
import { AlertManagerService } from '../alert-manager.service';
import { CHANNEL, PRESET, SERVICES } from '../alert-manager.spec-data';
import type { AlertPreset } from '../alert-manager.types';
import { AlertPresetModalComponent, mergedDatasets } from '../alert-preset-modal/alert-preset-modal.component';
import { AlertPresetServicesModalComponent } from '../alert-preset-services-modal/alert-preset-services-modal.component';

import { AlertPresetsPageComponent } from './alert-presets-page.component';

const PROVIDED: AlertPreset = {
  ...PRESET,
  id: 'preset-2',
  userId: null,
  provided: true,
  editable: false,
  name: 'Basics',
  services: [],
};

describe('alert presets', () => {
  let service: Record<string, jest.Mock>;
  let notify: { success: jest.Mock; error: jest.Mock };

  beforeEach(() => {
    service = {
      presets: jest.fn(() => of([PRESET, PROVIDED])),
      services: jest.fn(() => of(SERVICES)),
      channels: jest.fn(() => of([CHANNEL])),
      datasets: jest.fn(() => of([])),
      savePreset: jest.fn(() => of(PRESET)),
      deletePreset: jest.fn(() => of(undefined)),
      assignPreset: jest.fn(() => of(PRESET)),
      detachPreset: jest.fn(() => of(PRESET)),
      applyPresetUpdate: jest.fn(() => of(PRESET)),
    };
    notify = { success: jest.fn(), error: jest.fn() };
  });

  function configure(adminMode = false) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [ALERTS_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
        { provide: AlertManagerService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])), getUser: jest.fn(() => of(null)) } },
      ],
    });
  }

  describe('page', () => {
    function setup(adminMode = false) {
      configure(adminMode);

      const fixture = TestBed.createComponent(AlertPresetsPageComponent);

      fixture.detectChanges();

      return { page: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
    }

    it('lists own and provided presets; provided ones are read-only', () => {
      const { page, element } = setup();

      expect(element.textContent).toContain('Web server');
      expect(element.textContent).toContain('Provided for you');
      expect(page.rowMenu(PRESET).map((item) => item.id)).toEqual(['edit', 'services', 'delete']);
      expect(page.rowMenu(PROVIDED).map((item) => item.id)).toEqual(['view', 'services']);
    });

    it('deletes a preset and keeps its alerts when asked to', () => {
      const { page } = setup();

      page.onRowAction(PRESET, 'delete');
      expect(page.deleteOpen()).toBe(true);
      page.confirmDelete(true);
      expect(service['deletePreset']).toHaveBeenCalledWith('preset-1', true, false);
      expect(service['presets']).toHaveBeenCalledTimes(2);
    });

    it('admins filter by customer', () => {
      const { page, element } = setup(true);

      expect(element.textContent).toContain('All customers');
      page.filterCustomer('user-1');
      expect(service['presets']).toHaveBeenLastCalledWith(true, 'user-1');
    });
  });

  describe('modal', () => {
    function setup(preset: AlertPreset | null, adminMode = false) {
      configure();

      const fixture = TestBed.createComponent(AlertPresetModalComponent);

      fixture.componentRef.setInput('preset', preset);
      fixture.componentRef.setInput('adminMode', adminMode);
      fixture.componentRef.setInput('open', true);
      fixture.detectChanges();

      return fixture.componentInstance;
    }

    it('keeps the ids of existing alerts and adds new ones', () => {
      const modal = setup(PRESET);

      modal.rules = [...modal.rules, { ...modal.newRule(), name: 'Load', threshold: 4 }];
      expect(modal.canSave()).toBe(true);
      modal.save();

      const [id, input, admin] = service['savePreset'].mock.calls[0];

      expect([id, admin]).toEqual(['preset-1', false]);
      expect(input.rules.map((rule: { id?: string }) => rule.id)).toEqual(['preset-rule-1', undefined]);
      expect(input).not.toHaveProperty('userId');
      expect(modal.open()).toBe(false);
    });

    it('offers the values of an example service', () => {
      const ref = { kind: 'meter', meterKey: 'traffic', measure: 'value' } as const;
      const modal = setup(null);

      service['datasets'].mockReturnValue(of([{ ref, label: 'Traffic', group: null, unit: 'GB', current: 1 }]));
      modal.setExample('item-1');
      expect(service['datasets']).toHaveBeenCalledWith(SERVICES[0], false);
      expect(modal.datasets()).toHaveLength(9);
      modal.setExample('');
      expect(modal.datasets()).toHaveLength(8);
      expect(mergedDatasets(modal.datasets())).toHaveLength(8);
    });

    it('admins create presets for everyone without channels, or for one customer', () => {
      const modal = setup(null, true);

      expect(modal.audience).toBe('everyone');
      expect(modal.chooseChannels()).toBe(false);
      expect(service['channels']).not.toHaveBeenCalled();
      modal.name = 'Basics';
      Object.assign(modal.rules[0], { name: 'CPU', threshold: 90 });
      modal.setAudience('customer');
      expect(modal.canSave()).toBe(false);
      modal.setUser('user-2');
      expect(service['channels']).toHaveBeenCalledWith(true, 'user-2');
      expect(modal.canSave()).toBe(true);
      modal.save();
      expect(service['savePreset']).toHaveBeenCalledWith(null, expect.objectContaining({ userId: 'user-2' }), true);
    });

    it('drops channels of the previous customer', () => {
      const modal = setup(null, true);

      modal.setAudience('customer');
      modal.setUser('user-1');
      Object.assign(modal.rules[0], { receivers: 'selected', channelIds: ['channel-1'] });
      modal.setUser('user-2');
      expect(modal.rules[0]).toMatchObject({ receivers: 'default', channelIds: [] });
    });

    it('shows provided presets read-only', () => {
      const modal = setup(PROVIDED);

      expect(modal.readOnly()).toBe(true);
      expect(document.querySelector('[data-testid="alert-preset-save"]')).toBeNull();
    });
  });

  describe('services modal', () => {
    function setup() {
      configure();

      const fixture = TestBed.createComponent(AlertPresetServicesModalComponent);

      fixture.componentRef.setInput('preset', PRESET);
      fixture.componentRef.setInput('open', true);
      fixture.detectChanges();

      return { fixture, modal: fixture.componentInstance };
    }

    it('adds and removes services in one save', () => {
      const { modal } = setup();

      expect(service['services']).toHaveBeenCalledWith(false, 'user-1');
      modal.selected.set(['item-2']);
      modal.keepRules.set(false);
      modal.save();
      expect(service['assignPreset']).toHaveBeenCalledWith('preset-1', ['item-2'], false);
      expect(service['detachPreset']).toHaveBeenCalledWith('preset-1', 'item-1', false, false);
      expect(modal.open()).toBe(false);
    });

    it('applies a waiting update without losing the selection', () => {
      const { fixture, modal } = setup();

      modal.selected.set(['item-1', 'item-2']);
      modal.apply('item-1');
      expect(service['applyPresetUpdate']).toHaveBeenCalledWith('preset-1', 'item-1', false);
      fixture.componentRef.setInput('preset', {
        ...PRESET,
        services: [{ ...PRESET.services[0], updateAvailable: false }],
      });
      fixture.detectChanges();
      expect(modal.waiting()).toEqual([]);
      expect(modal.selected()).toEqual(['item-1', 'item-2']);
    });

    it('stays open with the reason of a failure', () => {
      const { modal } = setup();

      service['assignPreset'].mockReturnValue(throwError(() => ({ error: { code: 'too_many_rules' } })));
      modal.selected.set(['item-1', 'item-2']);
      modal.save();
      expect(modal.open()).toBe(true);
      expect(modal.error()).toContain('maximum number of alerts');
    });
  });
});
