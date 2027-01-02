import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of } from 'rxjs';

import { ALERTS_ADMIN_ROUTE_DATA_KEY } from '../../constants/alert-manager.constants';
import {
  type AlertMocks,
  CHANNEL,
  createAlertService,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';
import type { AlertChannel } from '../../types/alert-manager.types';

import { AlertChannelsPageComponent } from './alert-channels-page.component';

const LOGIN: AlertChannel = {
  ...CHANNEL,
  id: 'login',
  kind: 'login_email',
  name: '',
  address: 'a@example.com',
  isDefault: true,
};

@Component({ selector: 'decabill-customer-select', template: '' })
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('AlertChannelsPageComponent', () => {
  let service: AlertMocks;
  let clipboard: { copy: jest.Mock };

  function setup(adminMode = false) {
    service = createAlertService({ listChannels: jest.fn(() => of([LOGIN, CHANNEL])) });
    clipboard = { copy: jest.fn() };
    TestBed.configureTestingModule({
      imports: [AlertChannelsPageComponent],
      providers: [
        ...provideAlertManagerTesting(service, { clipboard }),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [ALERTS_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
      ],
    });

    const fixture = TestBed.createComponent(AlertChannelsPageComponent);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('lists the channels and marks the default', () => {
    const { element, page } = setup();

    expect(element.textContent).toContain('Login email');
    expect(element.querySelectorAll('[data-testid="alert-channel-default"]')).toHaveLength(1);
    expect(page.rowMenu(LOGIN).map((item) => item.id)).toEqual(['edit', 'test', 'default']);
    expect(page.rowMenu({ ...CHANNEL, confirmed: false }).map((item) => item.id)).toEqual([
      'edit',
      'confirm',
      'default',
      'rotate',
      'delete',
    ]);
  });

  it('shows the signing secret of a new webhook once', () => {
    const { page } = setup();

    page.continueWith({ ...CHANNEL, signingSecret: 'secret-1' });
    expect(service['listChannels']).toHaveBeenCalledTimes(2);
    expect(page.secret()).toBe('secret-1');
    expect(page.secretOpen()).toBe(true);
    page.copySecret();
    expect(clipboard.copy).toHaveBeenCalledWith('secret-1');
    page.closeSecret();
    expect(page.secret()).toBe('');
  });

  it('asks for the code of a new email address', () => {
    const { page } = setup();
    const email: AlertChannel = { ...CHANNEL, kind: 'email', confirmed: false };

    page.continueWith(email);
    expect(page.codeOpen()).toBe(true);
    expect(page.selected()).toBe(email);
  });

  it('runs the row actions', () => {
    jest.useFakeTimers();

    const { page } = setup();

    page.onRowAction(CHANNEL, 'test');
    expect(service['testChannel']).toHaveBeenCalledWith('channel-1', false);
    expect(service['listChannels']).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(4000);
    expect(service['listChannels']).toHaveBeenCalledTimes(3);
    page.onRowAction(CHANNEL, 'default');
    expect(service['setDefaultChannel']).toHaveBeenCalledWith('channel-1', false);
    page.onRowAction(CHANNEL, 'rotate');
    page.rotateSecret();
    expect(page.secret()).toBe('new-secret');
    page.onRowAction(CHANNEL, 'delete');
    page.confirmDelete();
    expect(service['deleteChannel']).toHaveBeenCalledWith('channel-1', false);
    jest.useRealTimers();
  });

  it('admins choose the customer', () => {
    const { page } = setup(true);

    page.filterCustomer('user-1');
    expect(service['listChannels']).toHaveBeenLastCalledWith(true, 'user-1');
  });

  it('shows the history of all services', () => {
    const { page, fixture, element } = setup();

    page.view.set('history');
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    expect(element.textContent).toContain('web-1');
  });
});
