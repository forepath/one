import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { SERVICE } from '../../testing/dns-manager.testing';
import type { DnsAdminSubdomain } from '../../types/dns-domains.types';

import { DnsZoneSubdomainsComponent } from './dns-zone-subdomains.component';

const SUBDOMAIN: DnsAdminSubdomain = {
  ...SERVICE,
  name: 'demo.shop.example',
  label: 'demo',
  origin: 'customer',
  serviceName: 'Server',
  customerEmail: null,
  createdAt: '2026-12-01T00:00:00.000Z',
};

describe('DnsZoneSubdomainsComponent', () => {
  it('lists the subdomains and opens their services', () => {
    TestBed.configureTestingModule({ imports: [DnsZoneSubdomainsComponent], providers: [provideRouter([])] });
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(DnsZoneSubdomainsComponent);

    fixture.componentRef.setInput('subdomains', [SUBDOMAIN]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('demo.shop.example');
    expect(fixture.componentInstance.columns.map(({ value }) => value?.(SUBDOMAIN))).toEqual([
      'demo.shop.example',
      '-',
      'Server',
      'Writable',
      expect.stringContaining('2026'),
    ]);

    fixture.componentInstance.open(SUBDOMAIN);
    fixture.componentInstance.open({ ...SUBDOMAIN, itemId: null });
    expect(navigate.mock.calls).toEqual([[['/administration/subscriptions', 's1', 'services', 'i1', 'dns-manager']]]);
  });
});
