import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { NETWORK_ADMIN_ROUTE_DATA_KEY, NETWORK_PRESET_KIND_ROUTE_DATA_KEY } from '../network-manager.constants';
import { NetworkPresetModalComponent } from '../network-preset-modal/network-preset-modal.component';
import { NetworkPresetServicesModalComponent } from '../network-preset-services-modal/network-preset-services-modal.component';
import { NetworkPresetsService } from '../network-presets.service';
import { FIREWALL_PRESET, PRESET_DETAIL, SERVICE_PRESET } from '../network-presets.test-fixtures';
import type { NetworkPreset } from '../network-presets.types';

import { NetworkPresetsPageComponent } from './network-presets-page.component';

const SERVICES = [
  { subscriptionId: 'sub-1', itemId: 'item-1', name: 'web-1', subscriptionNumber: 'SUB-1', presetIds: ['preset-1'] },
  { subscriptionId: 'sub-2', itemId: 'item-2', name: 'web-2', subscriptionNumber: 'SUB-2', presetIds: [] },
];
const PROVIDED: NetworkPreset = { ...FIREWALL_PRESET, id: 'preset-9', userId: null, provided: true, readOnly: true };

describe('Network presets page', () => {
  const notify = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
  let service: Record<string, jest.Mock>;

  beforeEach(() => {
    jest.clearAllMocks();
    service = {
      presets: jest.fn(() => of([FIREWALL_PRESET, PROVIDED])),
      preset: jest.fn((id: string) => of(id === 'preset-9' ? { ...PROVIDED, assignments: [] } : PRESET_DETAIL)),
      services: jest.fn(() => of(SERVICES)),
      createPreset: jest.fn(() => of(FIREWALL_PRESET)),
      updatePreset: jest.fn(() => of(FIREWALL_PRESET)),
      deletePreset: jest.fn(() => of(undefined)),
      assignPreset: jest.fn(() => of({ assigned: 1, skipped: 0 })),
      resumeRollout: jest.fn(() => of(FIREWALL_PRESET)),
    };
  });

  function configure(data: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      imports: [NetworkPresetsPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
        { provide: NetworkPresetsService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])), getUser: jest.fn(() => of(null)) } },
      ],
    });
  }

  function renderPage(data: Record<string, unknown> = {}) {
    configure(data);

    const fixture = TestBed.createComponent(NetworkPresetsPageComponent);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  describe('list', () => {
    it('shows own and provided presets; provided ones are read-only', () => {
      const { page, el } = renderPage();

      expect(service['presets']).toHaveBeenCalledWith('firewall', false);
      expect(el.textContent).toContain('Web server');
      expect(page.rowMenu(FIREWALL_PRESET).map((item) => item.id)).toEqual(['edit', 'services', 'delete']);
      // In use: it has to be removed from its services first.
      expect(page.rowMenu(FIREWALL_PRESET)[2].disabled).toBe(true);
      expect(page.rowMenu(PROVIDED).map((item) => item.label)).toEqual(['View', 'Services']);
    });

    it('takes kind and area from the route', () => {
      const { page } = renderPage({
        [NETWORK_PRESET_KIND_ROUTE_DATA_KEY]: 'ips',
        [NETWORK_ADMIN_ROUTE_DATA_KEY]: true,
      });

      expect(service['presets']).toHaveBeenCalledWith('ips', true);
      page.userId.set('user-2');
      // Another customer sees the provided preset only.
      expect(page.visibleRows().map((row) => row.id)).toEqual(['preset-9']);
    });

    it('goes on with a stopped rollout', () => {
      const { page } = renderPage();
      const halted: NetworkPreset = {
        ...FIREWALL_PRESET,
        rolloutState: 'halted',
        assignmentCounts: { pending: 2, sync: 0, update_available: 0, failed: 1 },
      };

      expect(page.rowMenu(halted).map((item) => item.id)).toContain('resume');
      page.onRowAction(halted, 'resume');
      expect(service['resumeRollout']).toHaveBeenCalledWith('preset-1', false);
    });

    it('explains why a preset cannot be deleted', () => {
      const { page } = renderPage();

      service['deletePreset'].mockReturnValue(throwError(() => ({ error: { code: 'NETWORK_PRESET_IN_USE' } })));
      page.onRowAction(FIREWALL_PRESET, 'delete');
      page.confirmDelete();
      expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Services use this preset'));
    });
  });

  describe('form', () => {
    function renderForm(preset: NetworkPreset | null, kind = 'firewall', adminMode = false) {
      configure();

      const fixture = TestBed.createComponent(NetworkPresetModalComponent);

      fixture.componentRef.setInput('kind', kind);
      fixture.componentRef.setInput('preset', preset);
      fixture.componentRef.setInput('adminMode', adminMode);
      fixture.componentRef.setInput('open', true);
      fixture.detectChanges();
      fixture.detectChanges();

      return fixture.componentInstance;
    }

    it('sends the version and keeps the ids of the rules', () => {
      const form = renderForm(FIREWALL_PRESET);

      form.form().rules.push({ ...form.newRule(), port: '80' });
      form.save();
      expect(service['updatePreset']).toHaveBeenCalledWith(
        'preset-1',
        {
          version: 3,
          name: 'Web server',
          description: 'HTTPS and the office',
          rules: [
            expect.objectContaining({ id: 'rule-web' }),
            expect.objectContaining({ id: 'rule-office', enabled: false }),
            { enabled: true, action: 'allow', protocol: 'tcp', port: '80', family: 'both' },
          ],
        },
        false,
      );
    });

    it('provides a preset to everyone unless an admin picks a customer', () => {
      const form = renderForm(null, 'ips', true);

      expect(form.canSave()).toBe(false);
      form.form().name = 'Standard';
      form.save();
      expect(service['createPreset'].mock.calls[0][0]).not.toHaveProperty('userId');
      form.form().userId = 'user-2';
      form.save();
      expect(service['createPreset'].mock.calls[1][0]).toEqual(
        expect.objectContaining({ kind: 'ips', userId: 'user-2', ips: expect.objectContaining({ mode: 'detect' }) }),
      );
    });

    it('does not save a provided preset or wrong rules', () => {
      const form = renderForm(PROVIDED);

      expect(document.querySelector('[data-testid="network-preset-save"]')).toBeNull();
      form.save();
      expect(service['updatePreset']).not.toHaveBeenCalled();
      form.form().rules[0].port = 'https';
      expect(form.canSave()).toBe(false);
    });
  });

  describe('services', () => {
    function renderServices(presetId: string, adminMode = false) {
      configure();

      const fixture = TestBed.createComponent(NetworkPresetServicesModalComponent);

      fixture.componentRef.setInput('presetId', presetId);
      fixture.componentRef.setInput('adminMode', adminMode);
      fixture.componentRef.setInput('open', true);
      fixture.detectChanges();
      fixture.detectChanges();

      return fixture.componentInstance;
    }

    it('offers services without the preset and applies it to them', () => {
      const modal = renderServices('preset-1');

      expect(modal.assignments()).toEqual([SERVICE_PRESET]);
      expect(modal.serviceItems().map((item) => item.id)).toEqual(['item-2']);
      modal.selected.set(['item-2']);
      modal.assign();
      expect(service['assignPreset']).toHaveBeenCalledWith('preset-1', [SERVICES[1]], false);
      expect(notify.success).toHaveBeenCalled();
      expect(notify.warning).not.toHaveBeenCalled();
    });

    it('lets admins choose the customer of a provided preset first', () => {
      const modal = renderServices('preset-9', true);

      expect(modal.choosesCustomer()).toBe(true);
      expect(service['services']).not.toHaveBeenCalled();
      modal.chooseCustomer('user-2');
      expect(service['services']).toHaveBeenCalledWith(true, 'user-2');
    });

    it('goes on after a failed service', () => {
      service['preset'].mockReturnValue(
        of({
          ...PRESET_DETAIL,
          rolloutState: 'halted',
          assignments: [{ ...SERVICE_PRESET, state: 'failed', error: 'Not reachable' }],
        }),
      );

      const modal = renderServices('preset-1');

      expect(document.querySelector('[data-testid="network-preset-halted"]')).not.toBeNull();
      expect(modal.canResume()).toBe(true);
      modal.resume();
      expect(service['resumeRollout']).toHaveBeenCalledWith('preset-1', false);
    });

    it('tells admins that only the customers with a failed service wait', () => {
      service['preset'].mockReturnValue(
        of({ ...PRESET_DETAIL, rolloutState: 'halted', assignments: [{ ...SERVICE_PRESET, state: 'failed' }] }),
      );
      renderServices('preset-1', true);
      expect(document.querySelector('[data-testid="network-preset-halted"]')?.textContent).toContain(
        'other customers are not affected',
      );
    });
  });
});
