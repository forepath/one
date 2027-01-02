import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { CONTACT, createNotify, findByTestId, provideDomainManagerTesting } from '../../testing/domain-manager.testing';
import type { DomainContact } from '../../types/domain-manager.types';

import { DomainContactModalComponent } from './domain-contact-modal.component';

describe('DomainContactModalComponent', () => {
  let contacts: Record<string, jest.Mock>;
  let host: Record<string, jest.Mock>;
  let saved: jest.Mock;

  function open(contact: DomainContact | null, fields: object[] = []) {
    const fixture = TestBed.createComponent(DomainContactModalComponent);

    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentRef.setInput('contact', contact);
    fixture.componentRef.setInput('fields', fields);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    contacts = { save: jest.fn(() => of(CONTACT)) };
    host = { getProfile: jest.fn(() => of({ firstName: 'Ada', lastName: 'Example', city: 'Berlin' })) };
    saved = jest.fn();
    TestBed.configureTestingModule({
      imports: [DomainContactModalComponent],
      providers: provideDomainManagerTesting({ contacts, host, notify: createNotify() }),
    });
  });

  it('starts a new contact with the details of the customer', () => {
    expect(open(null).componentInstance.form()).toMatchObject({ firstName: 'Ada', city: 'Berlin' });
  });

  it('keeps what was typed before the details arrived', () => {
    const profile = new Subject();

    host['getProfile'].mockReturnValue(profile);

    const modal = open(null).componentInstance;

    modal.set({ firstName: 'Grace' });
    profile.next({ firstName: 'Ada' });
    expect(modal.form().firstName).toBe('Grace');
  });

  it('saves a contact and closes', () => {
    const modal = open(CONTACT).componentInstance;

    expect(host['getProfile']).not.toHaveBeenCalled();
    modal.set({ email: ' new@example.com ' });
    modal.submit();
    expect(contacts['save']).toHaveBeenCalledWith('c1', expect.objectContaining({ email: 'new@example.com' }));
    expect(saved).toHaveBeenCalledWith(CONTACT);
    expect(modal.open()).toBe(false);
  });

  it('stays open with the reason when the server refuses', () => {
    contacts['save'].mockReturnValue(throwError(() => new Error('No')));

    const fixture = open(CONTACT);

    fixture.componentInstance.submit();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(fixture.componentInstance.error()).toBe('No');
    expect(findByTestId(fixture, 'domain-contact-error')).not.toBeNull();
  });

  it('asks for the details of the domain ending', () => {
    const fixture = open(CONTACT, [{ key: 'vat', label: 'VAT id', required: true }]);
    const modal = fixture.componentInstance;

    expect(findByTestId(fixture, 'domain-contact-extra')?.textContent).toContain('VAT id');
    modal.submit();
    expect(contacts['save']).not.toHaveBeenCalled();
    modal.setExtra('vat', 'DE1');
    modal.submit();
    expect(contacts['save']).toHaveBeenCalledWith('c1', expect.objectContaining({ extra: { vat: 'DE1' } }));
  });
});
