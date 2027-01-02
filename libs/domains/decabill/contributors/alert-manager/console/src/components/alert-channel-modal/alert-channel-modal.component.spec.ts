import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of, throwError } from 'rxjs';

import {
  type AlertMocks,
  CHANNEL,
  createAlertService,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';
import type { AlertChannel } from '../../types/alert-manager.types';

import { AlertChannelModalComponent } from './alert-channel-modal.component';

@Component({ selector: 'decabill-customer-select', template: '' })
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('AlertChannelModalComponent', () => {
  let service: AlertMocks;
  let saved: jest.Mock;

  function setup(channel: AlertChannel | null, inputs: Record<string, unknown> = {}) {
    service = createAlertService();
    saved = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        ...provideAlertManagerTesting(service),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
      ],
    });

    const fixture = TestBed.createComponent(AlertChannelModalComponent);

    fixture.componentInstance.saved.subscribe(saved);

    for (const [name, value] of Object.entries({ channel, open: true, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('passes the signing secret of a new webhook on', () => {
    const modal = setup(null);
    const created = { ...CHANNEL, signingSecret: 'secret-1' };

    service['createChannel'].mockReturnValue(of(created));
    Object.assign(modal.form, { kind: 'webhook', name: 'Ops' });
    expect(modal.canSave()).toBe(false);
    modal.form.url = 'https://hooks.example.com/x';
    modal.save();
    expect(saved).toHaveBeenCalledWith(created);
    expect(modal.open()).toBe(false);
  });

  it('admins choose the customer', () => {
    const modal = setup(null, { adminMode: true });

    Object.assign(modal.form, { name: 'Team', email: 'team@example.com' });
    expect(modal.canSave()).toBe(false);
    modal.form.userId = 'user-2';
    modal.save();
    expect(service['createChannel']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-2' }), true);
  });

  it('starts with the customer of the filter', () => {
    expect(setup(null, { adminMode: true, defaultUserId: 'user-1' }).form.userId).toBe('user-1');
  });

  it('changes a channel and stays open with the reason of a failure', () => {
    const modal = setup(CHANNEL);

    service['updateChannel'].mockReturnValue(throwError(() => ({ error: { message: 'Nope' } })));
    modal.save();
    expect(service['updateChannel']).toHaveBeenCalledWith(
      'channel-1',
      { name: 'Ops', enabled: true, sendResolved: true },
      false,
    );
    expect([modal.open(), modal.error(), modal.busy()]).toEqual([true, 'Nope', false]);
    expect(saved).not.toHaveBeenCalled();
  });
});
