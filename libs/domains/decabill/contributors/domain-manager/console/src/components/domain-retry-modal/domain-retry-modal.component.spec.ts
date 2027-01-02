import { TestBed } from '@angular/core/testing';

import { CONTACT, DOMAIN } from '../../testing/domain-manager.testing';

import { DomainRetryModalComponent } from './domain-retry-modal.component';

describe('DomainRetryModalComponent', () => {
  function open(patch: object = {}) {
    const fixture = TestBed.createComponent(DomainRetryModalComponent);
    const submitted = jest.fn();

    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentRef.setInput('domain', { ...DOMAIN, ...patch });
    fixture.componentRef.setInput('contacts', [CONTACT]);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance, submitted };
  }

  it('needs a new code only for transfers', () => {
    const transfer = open({ action: 'transfer' });

    transfer.modal.submit();
    expect(transfer.submitted).not.toHaveBeenCalled();
    transfer.modal.authCode.set(' code ');
    transfer.modal.submit();
    expect(transfer.submitted).toHaveBeenCalledWith({ authCode: 'code', ownerContactId: 'c1' });

    const registration = open({ contacts: { ...DOMAIN.contacts, owner: null } });

    registration.modal.submit();
    expect(registration.submitted).toHaveBeenCalledWith({});
  });
});
