import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CONTACT, DOMAIN } from '../../testing/domain-manager.testing';

import { DomainRolesModalComponent } from './domain-roles-modal.component';

describe('DomainRolesModalComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  function open(patch: object = {}) {
    const fixture = TestBed.createComponent(DomainRolesModalComponent);
    const submitted = jest.fn();

    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentRef.setInput('domain', { ...DOMAIN, ...patch });
    fixture.componentRef.setInput('contacts', [CONTACT, { ...CONTACT, id: 'c2' }]);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance, submitted };
  }

  it('needs an owner; the other contacts can be the same', () => {
    const { modal, submitted } = open();

    expect(modal.roles()).toEqual({ owner: 'c1', admin: '', tech: '', billing: '' });
    modal.setRole('tech', 'c2');
    modal.submit();
    expect(submitted).toHaveBeenCalledWith({
      ownerContactId: 'c1',
      adminContactId: null,
      techContactId: 'c2',
      billingContactId: null,
    });
    modal.setRole('owner', '');
    modal.submit();
    expect(submitted).toHaveBeenCalledTimes(1);
  });
});
