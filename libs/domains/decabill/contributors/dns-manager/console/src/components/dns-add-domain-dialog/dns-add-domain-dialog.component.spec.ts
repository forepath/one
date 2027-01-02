import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import { createNotify, provideDnsManagerTesting } from '../../testing/dns-manager.testing';
import type { DnsAddedDomain } from '../../types/dns-own-domains.types';

import { DnsAddDomainDialogComponent } from './dns-add-domain-dialog.component';

const offer = (zoneId: string, labelMode = 'custom_or_generated'): object => ({
  zoneId,
  zoneName: `${zoneId}.example`,
  labelMode,
  canClaim: true,
});

describe('DnsAddDomainDialogComponent', () => {
  let manager: Record<string, jest.Mock>;
  let domains: Record<string, jest.Mock>;
  let host: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;
  let added: DnsAddedDomain[];
  let fixture: ComponentFixture<DnsAddDomainDialogComponent>;
  let dialog: DnsAddDomainDialogComponent;

  function openDialog(overview: object, adminMode = false): void {
    manager['overview'].mockReturnValue(
      of({ grants: [], offers: [], limits: { allowCustomerZones: true, defaultAccess: 'read' }, ...overview }),
    );
    TestBed.inject(DnsManagerFacade).load({
      kind: 'overview',
      service: { subscriptionId: 'sub-1', itemId: 'item-1' },
      adminMode,
    });
    fixture.componentRef.setInput('adminMode', adminMode);
    dialog.open.set(true);
    fixture.detectChanges();
  }

  beforeEach(() => {
    manager = {
      overview: jest.fn(),
      suggestSubdomain: jest.fn(() => of({ zoneId: 'z1', label: 'calm-fox', expiresAt: '2026-12-01T00:15:00.000Z' })),
      claimSubdomain: jest.fn(() => of({ id: 'g7' })),
      addCustomerZone: jest.fn(() => of({ id: 'g2', zone: { status: 'active' } })),
      createGrant: jest.fn(() => of({ id: 'g3' })),
    };
    domains = { assign: jest.fn(() => of({ id: 'z9' })) };
    host = {
      listZones: jest.fn(() =>
        of([
          { id: 'hidden', name: 'a.example', kind: 'platform', allowCustomerSubdomains: false },
          { id: 'shared', name: 'b.example', kind: 'platform', allowCustomerSubdomains: true },
        ]),
      ),
    };
    notify = createNotify();
    added = [];
    TestBed.configureTestingModule({
      imports: [DnsAddDomainDialogComponent],
      providers: provideDnsManagerTesting({ manager, domains, host, notify }),
    });
    fixture = TestBed.createComponent(DnsAddDomainDialogComponent);
    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    dialog = fixture.componentInstance;
    dialog.added.subscribe((domain) => added.push(domain));
  });

  it('fills in a generated name when it opens and claims it', () => {
    openDialog({ offers: [offer('z1')] });
    expect(dialog.claimLabel()).toBe('calm-fox');
    expect(dialog.claimHeldUntil()).toEqual(new Date('2026-12-01T00:15:00.000Z'));

    dialog.submitClaim();
    expect(manager['claimSubdomain']).toHaveBeenCalledWith('sub-1', 'item-1', { zoneId: 'z1', label: 'calm-fox' });
    expect(notify.success).toHaveBeenCalledWith('Subdomain added.');
    expect(added).toEqual([{ grantId: 'g7' }]);
    expect(dialog.open()).toBe(false);
  });

  it('does not generate a name for zones in which it has to be chosen', () => {
    openDialog({ offers: [offer('z1', 'custom')] });
    expect(manager['suggestSubdomain']).not.toHaveBeenCalled();
  });

  it('ignores suggestions that come too late', () => {
    const answers = new Subject<object>();

    manager['suggestSubdomain'].mockReturnValue(answers);
    openDialog({ offers: [offer('z1'), offer('z2')] });
    dialog.setClaimZone('z2');
    answers.next({ zoneId: 'z1', label: 'late', expiresAt: '2026-12-01T00:15:00.000Z' });
    expect(dialog.claimLabel()).toBe('');

    dialog.setClaimLabel('typed');
    answers.next({ zoneId: 'z2', label: 'late', expiresAt: '2026-12-01T00:15:00.000Z' });
    expect(dialog.claimLabel()).toBe('typed');
  });

  it('keeps a failed claim inline in the open dialog and toasts it when the dialog is closed', () => {
    manager['claimSubdomain'].mockReturnValue(throwError(() => new Error('Name taken')));
    openDialog({ offers: [offer('z1')] });
    dialog.setClaimLabel('shop');
    dialog.submitClaim();
    expect(dialog.error()).toBe('Name taken');
    expect(notify.error).not.toHaveBeenCalled();

    dialog.open.set(false);
    dialog.submitClaim();
    expect(notify.error).toHaveBeenCalledWith('Name taken');
  });

  it('assigns an existing domain instead of adding it again', () => {
    openDialog({ availableDomains: [{ id: 'z9', name: 'shop.example' }] });
    dialog.ownDomain.set({ kind: 'existing', domainId: 'z9' });
    dialog.submitOwnDomain();

    expect(domains['assign']).toHaveBeenCalledWith('z9', { subscriptionId: 'sub-1', itemId: 'item-1' }, false);
    expect(manager['addCustomerZone']).not.toHaveBeenCalled();
    expect(added).toEqual([{ domainId: 'z9' }]);
  });

  it('adds a domain in the chosen DNS account', () => {
    openDialog({});
    dialog.ownDomain.set({ kind: 'new', name: 'shop.example', dnsAccountId: 'acc-1' });
    dialog.submitOwnDomain();

    expect(manager['addCustomerZone']).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      { name: 'shop.example', dnsAccountId: 'acc-1' },
      false,
    );
    expect(notify.success).toHaveBeenCalledWith('Domain added.');
    expect(added).toEqual([{ grantId: 'g2' }]);
  });

  it('points customers to the domain that is in the way, but not admins', () => {
    const refusal = { error: { code: 'DNS_DOMAIN_COVERED_BY_OWN', relation: 'same', parent: { id: 'z1', name: 'a' } } };

    manager['addCustomerZone'].mockReturnValue(throwError(() => refusal));

    for (const [adminMode, link] of [
      [false, ['/addons', 'domains', 'z1']],
      [true, null],
    ] as const) {
      openDialog({}, adminMode);
      dialog.ownDomain.set({ kind: 'new', name: 'a', dnsAccountId: null });
      dialog.submitOwnDomain();
      expect(dialog.errorLink()).toEqual(link);
    }
  });

  it('lets admins grant zones of customers and shared zones', () => {
    openDialog({}, true);
    expect(dialog.addKinds()).toEqual(['own', 'grant']);
    dialog.setAddKind('grant');
    dialog.setAddKind('own');
    dialog.setAddKind('grant');
    expect(host['listZones']).toHaveBeenCalledTimes(1);
    expect(dialog.adminZones().map(({ id }) => id)).toEqual(['shared']);

    dialog.adminGrantLabel.set(' ');
    dialog.submitAdminGrant();
    expect(manager['createGrant']).toHaveBeenCalledWith('sub-1', 'item-1', {
      zoneId: 'shared',
      label: null,
      access: 'read',
    });
    expect(notify.success).not.toHaveBeenCalled();
    expect(added).toEqual([{ grantId: 'g3' }]);
  });
});
