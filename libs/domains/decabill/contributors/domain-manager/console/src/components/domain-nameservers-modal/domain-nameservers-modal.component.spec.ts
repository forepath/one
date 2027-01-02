import { TestBed } from '@angular/core/testing';

import { DOMAIN, findByTestId } from '../../testing/domain-manager.testing';

import { DomainNameserversModalComponent } from './domain-nameservers-modal.component';

describe('DomainNameserversModalComponent', () => {
  function open(patch: object = {}) {
    const fixture = TestBed.createComponent(DomainNameserversModalComponent);
    const submitted = jest.fn();

    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentRef.setInput('domain', { ...DOMAIN, ...patch });
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance, submitted };
  }

  it('starts empty while the zone here is used, and else with the current names', () => {
    expect(open().modal.text()).toBe('');

    const { modal, submitted } = open({ nameserverMode: 'external' });

    expect(modal.text()).toBe('ns1.x.example\nns2.x.example');
    modal.text.set('a.example');
    modal.submit();
    expect(submitted).not.toHaveBeenCalled();
    modal.text.set('a.example B.example');
    modal.submit();
    expect(submitted).toHaveBeenCalledWith(['a.example', 'b.example']);
  });

  it('can go back to the zone here', () => {
    expect(findByTestId(open().fixture, 'domain-nameservers-zone')).toBeNull();

    const { fixture, modal } = open({ nameserverMode: 'external', zone: { ...DOMAIN.zone, state: 'kept' } });
    const used = jest.fn();

    modal.zoneRequested.subscribe(used);
    findByTestId(fixture, 'domain-nameservers-zone')?.querySelector('button')?.click();
    expect(used).toHaveBeenCalledTimes(1);
  });
});
