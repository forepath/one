import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { ALERTS_ADMIN_ROUTE_DATA_KEY } from '../alert-manager.constants';
import { AlertManagerService } from '../alert-manager.service';
import { CHANNEL, INCIDENT } from '../alert-manager.spec-data';
import type { AlertChannel } from '../alert-manager.types';

import { AlertChannelsPageComponent, channelForm, channelInput } from './alert-channels-page.component';

const LOGIN: AlertChannel = {
  ...CHANNEL,
  id: 'login',
  kind: 'login_email',
  name: '',
  address: 'a@example.com',
  isDefault: true,
};

describe('AlertChannelsPageComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: { success: jest.Mock; error: jest.Mock };

  function setup(adminMode = false) {
    service = {
      channels: jest.fn(() => of([LOGIN, CHANNEL])),
      incidents: jest.fn(() => of({ items: [INCIDENT], total: 1 })),
      createChannel: jest.fn(() => of(CHANNEL)),
      updateChannel: jest.fn(() => of(CHANNEL)),
      deleteChannel: jest.fn(() => of(undefined)),
      setDefaultChannel: jest.fn(() => of(CHANNEL)),
      requestCode: jest.fn(() => of(CHANNEL)),
      confirmChannel: jest.fn(() => of(CHANNEL)),
      rotateSecret: jest.fn(() => of({ ...CHANNEL, signingSecret: 'new-secret' })),
      testChannel: jest.fn(() => of(undefined)),
    };
    notify = { success: jest.fn(), error: jest.fn() };
    TestBed.configureTestingModule({
      imports: [AlertChannelsPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [ALERTS_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
        { provide: AlertManagerService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])), getUser: jest.fn(() => of(null)) } },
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

    service['createChannel'].mockReturnValue(of({ ...CHANNEL, signingSecret: 'secret-1' }));
    page.openForm(null);
    Object.assign(page.form, { kind: 'webhook', name: 'Ops' });
    expect(page.canSave()).toBe(false);
    page.form.url = 'https://hooks.example.com/x';
    page.save();
    expect(page.secret()).toBe('secret-1');
    expect(page.secretOpen()).toBe(true);
    page.closeSecret();
    expect(page.secret()).toBe('');
  });

  it('asks for the code of a new email address', () => {
    const { page } = setup();

    service['createChannel'].mockReturnValue(of({ ...CHANNEL, kind: 'email', confirmed: false }));
    page.openForm(null);
    Object.assign(page.form, { name: 'Team', email: 'team@example.com' });
    page.save();
    expect(page.codeOpen()).toBe(true);
    service['confirmChannel'].mockReturnValueOnce(throwError(() => ({ error: { code: 'code_invalid' } })));
    page.code = ' 123456 ';
    page.confirmCode();
    expect(page.codeError()).toBe('The code is not correct.');
    page.confirmCode();
    expect(service['confirmChannel']).toHaveBeenLastCalledWith('channel-1', '123456', false);
    expect(page.codeOpen()).toBe(false);
  });

  it('runs the row actions', () => {
    jest.useFakeTimers();

    const { page } = setup();

    page.onRowAction(CHANNEL, 'test');
    expect(service['testChannel']).toHaveBeenCalledWith('channel-1', false);
    expect(service['channels']).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(4000);
    expect(service['channels']).toHaveBeenCalledTimes(3);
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

    page.openForm(null);
    Object.assign(page.form, { name: 'Team', email: 'team@example.com' });
    expect(page.canSave()).toBe(false);
    page.form.userId = 'user-2';
    page.save();
    expect(service['createChannel']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-2' }), true);
    page.filterCustomer('user-1');
    expect(service['channels']).toHaveBeenLastCalledWith(true, 'user-1');
  });

  it('sends only what changed', () => {
    expect(channelInput(channelForm(LOGIN), LOGIN, false)).toEqual({ enabled: true, sendResolved: true });
    expect(channelInput(channelForm(CHANNEL), CHANNEL, false)).toEqual({
      name: 'Ops',
      enabled: true,
      sendResolved: true,
    });

    const email: AlertChannel = { ...CHANNEL, kind: 'email', address: 'a@example.com' };

    expect(channelInput(channelForm(email), email, false)).not.toHaveProperty('email');
    expect(channelInput({ ...channelForm(email), email: 'b@example.com' }, email, false)).toMatchObject({
      email: 'b@example.com',
    });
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
