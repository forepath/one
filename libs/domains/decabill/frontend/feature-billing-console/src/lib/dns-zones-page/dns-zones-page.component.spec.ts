import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { AdminDnsZonesService, ServicePlansService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import {
  DnsZonesPageComponent,
  dnsZoneStatusTone,
  emptyDnsZoneForm,
  toCreateDnsZoneInput,
} from './dns-zones-page.component';

describe('DNS zones page helpers', () => {
  it('builds create requests per bind mode', () => {
    const form = {
      ...emptyDnsZoneForm('cloudflare'),
      name: ' example.com ',
      providerZoneRef: ' ref ',
      isServiceHostnameZone: true,
    };

    expect(toCreateDnsZoneInput(form)).toEqual({
      name: 'example.com',
      kind: 'platform',
      providerType: 'cloudflare',
      providerZoneRef: 'ref',
      isServiceHostnameZone: true,
      allowCustomerSubdomains: false,
      description: null,
    });
    expect(toCreateDnsZoneInput({ ...form, bindMode: 'create' })).toEqual(
      expect.objectContaining({ createAtProvider: true }),
    );
    expect(toCreateDnsZoneInput({ ...form, bindMode: 'lookup' })).not.toHaveProperty('providerZoneRef');
  });

  it('drops platform-only flags for customer zones', () => {
    const input = toCreateDnsZoneInput({
      ...emptyDnsZoneForm(),
      name: 'c.example',
      kind: 'customer',
      isServiceHostnameZone: true,
      allowCustomerSubdomains: true,
    });

    expect(input.isServiceHostnameZone).toBe(false);
    expect(input.allowCustomerSubdomains).toBe(false);
  });

  it('maps status tones', () => {
    expect(dnsZoneStatusTone('active')).toBe('success');
    expect(dnsZoneStatusTone('pending')).toBe('warning');
    expect(dnsZoneStatusTone('error')).toBe('danger');
  });
});

describe('DnsZonesPageComponent feedback', () => {
  let service: Record<string, jest.Mock>;
  let notify: Record<'success' | 'error' | 'info' | 'warning' | 'result' | 'notify', jest.Mock>;
  let component: DnsZonesPageComponent;
  const zone = { id: 'z1', name: 'example.com', status: 'pending' } as never;

  beforeEach(() => {
    service = {
      listZones: jest.fn(() => of([])),
      listProviders: jest.fn(() => of([])),
      verifyZone: jest.fn(() => of({ id: 'z1', status: 'active' })),
      createZone: jest.fn(() => throwError(() => new Error('Zone exists'))),
    };
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminDnsZonesService, useValue: service },
        { provide: ServicePlansService, useValue: { listServicePlans: jest.fn(() => of([])) } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new DnsZonesPageComponent());
  });

  it('toasts the Verify result with the zone status tone', () => {
    component.verify(zone);

    expect(notify.result).toHaveBeenCalledWith({ tone: 'success', message: 'Zone checked: Active.' });
  });

  it('toasts a failed Verify (no dialog open)', () => {
    service['verifyZone'].mockReturnValue(throwError(() => new Error('Provider unreachable')));

    component.verify(zone);

    expect(notify.error).toHaveBeenCalledWith('Provider unreachable');
    expect(component.mutationError()).toBeNull();
  });

  it('keeps a failed create inline in the open dialog', () => {
    component.createOpen.set(true);
    component.createForm = { ...emptyDnsZoneForm('cloudflare'), name: 'example.com', bindMode: 'lookup' };

    component.submitCreate();

    expect(component.mutationError()).toBe('Zone exists');
    expect(notify.error).not.toHaveBeenCalled();
  });
});
