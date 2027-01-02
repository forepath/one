import { TestBed } from '@angular/core/testing';

import { CAPABILITIES, DOMAIN, findByTestId } from '../../testing/domain-manager.testing';
import type { RegisteredDomain } from '../../types/domain-manager.types';

import { DomainAlertsComponent } from './domain-alerts.component';

describe('DomainAlertsComponent', () => {
  function create(patch: Partial<RegisteredDomain> = {}) {
    const fixture = TestBed.createComponent(DomainAlertsComponent);

    fixture.componentRef.setInput('domain', { ...DOMAIN, ...patch });
    fixture.detectChanges();

    return fixture;
  }

  const click = (fixture: ReturnType<typeof create>, id: string): void =>
    findByTestId(fixture, id)?.querySelector('button')?.click();

  it('say nothing about a domain that works', () => {
    expect((create().nativeElement as HTMLElement).textContent?.trim()).toBe('');
  });

  it('name the nameservers a transfer waits for, and offer to try again where possible', () => {
    const waiting = create({ status: 'pending', errorCode: 'nameservers_required' });

    expect(findByTestId(waiting, 'domain-problem')?.textContent).toContain('ns1.x.example, ns2.x.example');
    expect(findByTestId(waiting, 'domain-retry')).toBeNull();
    expect(findByTestId(waiting, 'domain-in-progress')).toBeNull();

    const failed = create({
      status: 'failed',
      errorCode: 'not_available',
      capabilities: { ...CAPABILITIES, retry: true },
    });
    const retry = jest.fn();

    failed.componentInstance.retryRequested.subscribe(retry);
    click(failed, 'domain-retry');
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('remind of the email of the registry and can send it again', () => {
    const fixture = create({
      ownerVerificationPending: true,
      capabilities: { ...CAPABILITIES, resendVerification: true },
    });
    const sent = jest.fn();

    fixture.componentInstance.verificationRequested.subscribe(sent);
    click(fixture, 'domain-resend-verification');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('offer the zone that is ready, and tell of one that is not', () => {
    const fixture = create({ zone: { ...DOMAIN.zone, state: 'kept' } });
    const used = jest.fn();

    fixture.componentInstance.zoneRequested.subscribe(used);
    click(fixture, 'domain-use-zone');
    expect(used).toHaveBeenCalledTimes(1);
    expect(findByTestId(create({ zone: { ...DOMAIN.zone, state: 'blocked' } }), 'domain-zone-blocked')).not.toBeNull();
  });

  it('tell of orders in progress and suspended services', () => {
    const fixture = create({ status: 'ordered', suspended: true });

    expect(findByTestId(fixture, 'domain-in-progress')).not.toBeNull();
    expect(findByTestId(fixture, 'domain-suspended')).not.toBeNull();
  });
});
