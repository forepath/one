import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  buildNotificationEntry,
  createInitialNotificationCenterState,
  NOTIFICATION_CENTER_FEATURE_KEY,
  notificationCenterReducer,
  notificationAdded,
  type NotificationEntry,
  type ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { NotificationCenterPanelComponent } from './notification-center-panel/notification-center-panel.component';
import { NotificationCenterToggleComponent } from './notification-center-toggle/notification-center-toggle.component';
import { NotificationToastHostComponent } from './notification-toast-host/notification-toast-host.component';
import { provideNotificationPresenters } from './presenters/notification-presenter.types';
import { NotificationPresentersService } from './presenters/notification-presenters.service';

const event: ServerNotificationEvent = {
  id: 'e1',
  type: 'antivirus_threat.detected',
  severity: 'danger',
  occurredAt: '2026-12-21T10:00:00.000Z',
  params: { infected: 2, subscriptionId: 's1', itemId: 'i1' },
  source: 'antivirus',
};

function stateWith(entries: NotificationEntry[], toast = true) {
  const state = entries.reduceRight(
    (current, entry) => notificationCenterReducer(current, notificationAdded({ entry, toast })),
    createInitialNotificationCenterState(),
  );

  return { [NOTIFICATION_CENTER_FEATURE_KEY]: state };
}

describe('NotificationPresentersService', () => {
  function create(locale = 'en') {
    TestBed.configureTestingModule({
      providers: [
        { provide: LOCALE_ID, useValue: locale },
        NotificationPresentersService,
        provideNotificationPresenters(() => ({
          sources: { antivirus: 'Antivirus' },
          types: {
            'antivirus_threat.detected': {
              title: 'Threat detected',
              message: (e) => `${e.params['infected']} infected files`,
              link: (e) => ({ commands: ['/services', e.params['subscriptionId'], e.params['itemId']] }),
            },
            'hidden.event': { title: 'x', message: 'y', hidden: () => true },
            'status.event': { title: 'Done', message: 'ok', severity: () => 'success' },
          },
        })),
      ],
    });

    return TestBed.inject(NotificationPresentersService);
  }

  it('renders known types with title, message, link and OS notification for danger', () => {
    expect(create().render(event)).toMatchObject({
      severity: 'danger',
      title: 'Threat detected',
      message: '2 infected files',
      link: { commands: ['/services', 's1', 'i1'] },
      desktop: true,
      source: 'antivirus',
    });
  });

  it('hides and re-classifies events', () => {
    const service = create();

    expect(service.render({ ...event, type: 'hidden.event' })).toBeNull();
    expect(service.render({ ...event, type: 'status.event' })).toMatchObject({ severity: 'success', desktop: false });
  });

  it('falls back to the default message in the console language, then to the type', () => {
    const notice = {
      ...event,
      type: 'addon.notice',
      defaultMessage: { en: 'Signatures outdated', de: 'Signaturen veraltet' },
    };

    expect(create('de').render(notice)).toMatchObject({ title: 'Antivirus', message: 'Signaturen veraltet' });
    TestBed.resetTestingModule();
    expect(create('en').render(notice)?.message).toBe('Signatures outdated');
    TestBed.resetTestingModule();
    expect(create().render({ ...event, type: 'unknown.type', source: 'platform' })).toMatchObject({
      title: null,
      message: 'New event: unknown.type',
    });
  });
});

describe('notification center components', () => {
  const navigate = jest.fn();

  function setup(entries: NotificationEntry[], toast = true) {
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({ initialState: stateWith(entries, toast) }),
        { provide: Router, useValue: { navigate } },
        NotificationPresentersService,
      ],
    });

    return TestBed.inject(MockStore);
  }

  beforeEach(() => navigate.mockReset());

  it('toggle shows the unread count', () => {
    setup([buildNotificationEntry({ severity: 'info', message: 'a' })]);
    const fixture = TestBed.createComponent(NotificationCenterToggleComponent);

    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-testid="top-bar-notifications-count"]')?.textContent?.trim()).toBe('1');
  });

  it('toast host renders toasts and opens links', () => {
    const store = setup([
      buildNotificationEntry({ severity: 'danger', message: 'Threat', link: { commands: ['/services', 's1'] } }),
    ]);
    const dispatch = jest.spyOn(store, 'dispatch');
    const fixture = TestBed.createComponent(NotificationToastHostComponent);

    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const toasts = host.querySelectorAll('[data-testid="notification-toast"]');

    expect(toasts).toHaveLength(1);
    expect(toasts[0].textContent).toContain('Threat');
    (host.querySelector('[data-testid="fpc-toast-action"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/services', 's1'], { queryParams: {} });
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      '[Notification Center] Mark Read',
      '[Notification Center] Toast Dismissed',
    ]);
  });

  it('panel lists entries, filters them and renders text only', () => {
    setup(
      [
        buildNotificationEntry({ severity: 'success', message: 'Saved invoice' }),
        buildNotificationEntry({ severity: 'danger', message: '<img src=x onerror=alert(1)>' }),
      ],
      false,
    );
    const fixture = TestBed.createComponent(NotificationCenterPanelComponent);

    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelectorAll('[data-testid="notification-center-entry"]')).toHaveLength(2);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('<img src=x onerror=alert(1)>');

    (fixture.componentInstance as unknown as { search: { set(v: string): void } }).search.set('invoice');
    fixture.detectChanges();
    expect(host.querySelectorAll('[data-testid="notification-center-entry"]')).toHaveLength(1);
  });

  it('panel shows the empty state', () => {
    setup([]);
    const fixture = TestBed.createComponent(NotificationCenterPanelComponent);

    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No notifications');
  });
});

describe('route presenters', () => {
  it('registers presenters of a lazy feature with the application service', async () => {
    const { createEnvironmentInjector, EnvironmentInjector } = await import('@angular/core');
    const { provideRouteNotificationPresenters, NOTIFICATION_PRESENTER_REGISTRY } = await import(
      './presenters/notification-presenter.types'
    );

    TestBed.configureTestingModule({
      providers: [
        NotificationPresentersService,
        { provide: NOTIFICATION_PRESENTER_REGISTRY, useExisting: NotificationPresentersService },
      ],
    });
    const service = TestBed.inject(NotificationPresentersService);

    expect(service.render({ ...event, type: 'lazy.event', source: 'platform' })?.title).toBeNull();
    createEnvironmentInjector(
      [provideRouteNotificationPresenters(() => ({ types: { 'lazy.event': { title: 'Lazy', message: 'm' } } }))],
      TestBed.inject(EnvironmentInjector),
    );
    expect(service.render({ ...event, type: 'lazy.event' })?.title).toBe('Lazy');
  });
});
