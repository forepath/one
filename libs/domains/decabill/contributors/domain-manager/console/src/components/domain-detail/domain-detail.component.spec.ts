import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import {
  CAPABILITIES,
  CONTACT,
  createNotify,
  DOMAIN,
  findByTestId,
  provideDomainManagerTesting,
} from '../../testing/domain-manager.testing';
import type { RegisteredDomain } from '../../types/domain-manager.types';

import { DomainDetailComponent } from './domain-detail.component';

describe('DomainDetailComponent', () => {
  let domains: Record<string, jest.Mock>;
  let contacts: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;

  function create(patch: Partial<RegisteredDomain> = {}, adminMode = false) {
    const domain = { ...DOMAIN, ...patch };

    domains = {
      get: jest.fn(() => of(domain)),
      listOperations: jest.fn(() => of([])),
      update: jest.fn(() => of(domain)),
      resendVerification: jest.fn(() => of(undefined)),
    };
    contacts = { list: jest.fn(() => of([CONTACT, { ...CONTACT, id: 'c2', userId: 'other' }])) };
    notify = createNotify();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DomainDetailComponent],
      providers: provideDomainManagerTesting({ domains, contacts, notify }),
    });

    const fixture = TestBed.createComponent(DomainDetailComponent);

    fixture.componentRef.setInput('domainId', 'd1');
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.detectChanges();
    fixture.detectChanges();

    return { component: fixture.componentInstance, fixture, has: (id: string) => !!findByTestId(fixture, id) };
  }

  afterEach(() => jest.useRealTimers());

  it('offers only what the registrar can do', () => {
    const all = create();

    expect(['domain-renew', 'domain-lock', 'domain-privacy', 'domain-dnssec', 'domain-auth-code'].every(all.has)).toBe(
      true,
    );

    const none = create({
      capabilities: { ...CAPABILITIES, transferLock: false, authCode: false, nameservers: false, renew: false },
    });

    expect(['domain-renew', 'domain-auth-code', 'domain-nameservers-edit'].some(none.has)).toBe(false);
  });

  it.each([false, true])('names the domain first (administration: %s)', (adminMode) => {
    const { component, fixture } = create({ name: 'xn--mller-kva.example', displayName: 'müller.example' }, adminMode);

    expect(component.detailItems()[0]).toMatchObject({ value: 'müller.example', hint: 'xn--mller-kva.example' });
    expect(findByTestId(fixture, 'domain-details')?.textContent).toMatch(
      /Domain\s*müller\.example\s*xn--mller-kva\.example/,
    );
  });

  it('never offers the transfer code to staff', () => {
    expect(create({}, true).has('domain-auth-code')).toBe(false);
  });

  it('only offers the contacts of the customer the domain belongs to', () => {
    expect(
      create({}, true)
        .component.ownContacts()
        .map(({ id }) => id),
    ).toEqual(['c1']);
  });

  it('switches DNSSEC on directly for the zone here and asks for the keys of others', () => {
    const own = create();

    own.component.setDnssec(true);
    expect(domains['update'].mock.calls[0]).toMatchObject([
      'd1',
      { kind: 'setDnssec', input: { enabled: true } },
      false,
    ]);

    const external = create({ nameserverMode: 'external' });
    const record = { keyTag: 1, algorithm: 13, digestType: 2, digest: 'ab' };

    external.component.setDnssec(true);
    expect(domains['update']).not.toHaveBeenCalled();
    expect(external.component.dialog()).toBe('dnssec');
    external.component.switchDnssecOn(record);
    expect(domains['update'].mock.calls[0][1]).toMatchObject({ input: { enabled: true, dsRecords: [record] } });
    expect(external.component.dialog()).toBeNull();
    expect(notify.success).toHaveBeenCalledWith('DNSSEC is on.');
  });

  it('asks before what cannot be undone', () => {
    const { component } = create();

    component.setDnssec(false);
    expect(domains['update']).not.toHaveBeenCalled();
    component.confirm();
    expect(domains['update'].mock.calls[0][1]).toMatchObject({ kind: 'setDnssec', input: { enabled: false } });
    component.ask('renew');
    expect(domains['update']).toHaveBeenCalledTimes(1);
    component.confirm();
    expect(domains['update'].mock.calls[1][1]).toMatchObject({ kind: 'renew' });
    component.ask('zone');
    component.confirm();
    expect(domains['update'].mock.calls[2][1]).toMatchObject({ kind: 'setNameservers', input: { mode: 'zone' } });
  });

  it('keeps a dialog open with the reason of a refusal, and reports it otherwise', () => {
    const { component } = create();

    domains['update'].mockReturnValue(throwError(() => new Error('No')));
    component.setSwitch('lock', false);
    expect(notify.error).toHaveBeenCalledWith('No');

    component.openDialog('nameservers');
    component.setNameservers(['ns1.x.example', 'ns2.x.example']);
    expect([component.dialog(), component.dialogError()]).toEqual(['nameservers', 'No']);
    expect(notify.error).toHaveBeenCalledTimes(1);

    component.ask('renew');
    component.confirm();
    expect(component.dialog()).toBeNull();
    expect(notify.error).toHaveBeenCalledTimes(2);
  });

  it('tells when the email to the owner is sent again', () => {
    create().component.resendVerification();
    expect(domains['resendVerification']).toHaveBeenCalledWith('d1', false);
    expect(notify.success).toHaveBeenCalledWith('The email was sent again.');
  });

  it('follows a domain that waits for the registrar, and only such a domain', () => {
    jest.useFakeTimers();
    create();
    jest.advanceTimersByTime(60_000);
    expect(domains['get']).toHaveBeenCalledTimes(1);

    const { fixture } = create({ status: 'pending' });

    jest.advanceTimersByTime(60_000);

    const count = domains['get'].mock.calls.length;

    expect(count).toBeGreaterThan(1);
    fixture.destroy();
    jest.advanceTimersByTime(60_000);
    expect(domains['get']).toHaveBeenCalledTimes(count);
  });
});
