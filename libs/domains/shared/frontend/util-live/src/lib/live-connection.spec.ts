import { DOCUMENT } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { io } from 'socket.io-client';

import { LiveConnection } from './live-connection';
import { liveReload } from './live-reload';
import { LIVE_ENVIRONMENT } from './live.tokens';
import type { LiveNotice, LiveWatch } from './live.types';

jest.mock('socket.io-client', () => ({ io: jest.fn() }));

const updated = (area: string, id?: string): LiveNotice => ({ area, ...(id ? { id } : {}), action: 'updated' });

describe('live updates', () => {
  const handlers = new Map<string, (value?: unknown) => void>();
  const socket = {
    connected: false,
    on: (event: string, handler: (value?: unknown) => void) => handlers.set(event, handler),
    emit: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    removeAllListeners: jest.fn(),
  };
  let hidden = false;
  const fire = (event: string, value?: unknown): void => handlers.get(event)?.(value);
  const connect = (): void => {
    socket.connected = true;
    fire('connect');
  };
  const show = (visible: boolean): void => {
    hidden = !visible;
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
  };
  const watch = (...watches: LiveWatch[]) => {
    const next = jest.fn();

    return {
      next,
      subscription: TestBed.inject(LiveConnection)
        .watch(...watches)
        .subscribe(next),
    };
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    handlers.clear();
    socket.connected = false;
    hidden = false;
    (io as jest.Mock).mockReturnValue(socket);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LIVE_ENVIRONMENT,
          useValue: {
            url: 'http://api/socket/live',
            authExtra: { tenantId: 'acme' },
            resolveAuth: () => of({ Authorization: 'Bearer x' }),
          },
        },
      ],
    });
    jest.spyOn(TestBed.inject(DOCUMENT), 'hidden', 'get').mockImplementation(() => hidden);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jest.useRealTimers();
  });

  it('shares one connection, signs in again each time and ends with the last page', () => {
    const first = watch({ area: 'invoices' });
    const second = watch({ area: 'offers', id: '1' });
    const signIn = jest.fn();

    expect(io).toHaveBeenCalledTimes(1);
    (io as jest.Mock).mock.calls[0][1].auth(signIn);
    expect(signIn).toHaveBeenCalledWith({ Authorization: 'Bearer x', tenantId: 'acme' });

    connect();
    expect(socket.emit).toHaveBeenLastCalledWith('watch', {
      watches: [{ area: 'invoices' }, { area: 'offers', id: '1' }],
    });

    first.subscription.unsubscribe();
    expect(socket.emit).toHaveBeenLastCalledWith('watch', { watches: [{ area: 'offers', id: '1' }] });
    expect(socket.disconnect).not.toHaveBeenCalled();

    second.subscription.unsubscribe();
    jest.advanceTimersByTime(3_000);
    expect(socket.disconnect).toHaveBeenCalled();
  });

  it('turns several notices into one reload, only for pages that show them', () => {
    const all = watch({ area: 'invoices' });
    const one = watch({ area: 'invoices', id: '1' });
    const other = watch({ area: 'offers' });

    connect();
    fire('changed', { changes: [updated('invoices', '2')] });
    fire('changed', { changes: [updated('invoices', '3')] });
    jest.advanceTimersByTime(1_000);

    expect(all.next.mock.calls).toEqual([
      [{ reason: 'changes', notices: [updated('invoices', '2'), updated('invoices', '3')] }],
    ]);
    expect(one.next).not.toHaveBeenCalled();
    expect(other.next).not.toHaveBeenCalled();

    fire('changed', { changes: [updated('invoices')] });
    jest.advanceTimersByTime(1_000);
    expect(one.next).toHaveBeenCalledTimes(1);
  });

  it('waits in a hidden tab and loads once when it is visible again', () => {
    const { next } = watch({ area: 'invoices' });

    connect();
    show(false);
    fire('changed', { changes: [updated('invoices', '1')] });
    jest.advanceTimersByTime(10_000);
    fire('changed', { changes: [updated('invoices', '2')] });
    jest.advanceTimersByTime(10_000);
    expect(next).not.toHaveBeenCalled();

    show(true);
    jest.advanceTimersByTime(0);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('loads once after an interruption, but not after the first connection', () => {
    const { next } = watch({ area: 'invoices' });

    connect();
    jest.advanceTimersByTime(2_000);
    expect(next).not.toHaveBeenCalled();

    fire('disconnect', 'transport close');
    connect();
    jest.advanceTimersByTime(2_000);
    expect(next.mock.calls).toEqual([[{ reason: 'resumed', notices: [] }]]);
  });

  it('asks every minute without a connection', () => {
    const { next } = watch({ area: 'invoices' });

    fire('connect_error');
    expect(TestBed.inject(LiveConnection).state()).toBe('off');
    jest.advanceTimersByTime(60_001);
    expect(next.mock.calls).toEqual([[{ reason: 'interval', notices: [] }]]);

    connect();
    expect(TestBed.inject(LiveConnection).state()).toBe('live');
    jest.advanceTimersByTime(180_000);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('tries again once the server has ended the connection', () => {
    watch({ area: 'invoices' });
    connect();
    fire('disconnect', 'io server disconnect');
    jest.advanceTimersByTime(5_000);

    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('follows the entry of the page and stops with it', () => {
    const shown = signal<LiveWatch | null>({ area: 'invoices', id: '1' });
    const reload = jest.fn();

    @Component({ selector: 'shared-test-page', template: '' })
    class PageComponent {
      constructor() {
        liveReload(shown, reload);
      }
    }

    const fixture = TestBed.createComponent(PageComponent);

    fixture.detectChanges();
    connect();
    shown.set({ area: 'invoices', id: '2' });
    fixture.detectChanges();
    expect(socket.emit).toHaveBeenLastCalledWith('watch', { watches: [{ area: 'invoices', id: '2' }] });

    fire('changed', { changes: [updated('invoices', '2')] });
    jest.advanceTimersByTime(1_000);
    expect(reload).toHaveBeenCalledTimes(1);

    fixture.destroy();
    jest.advanceTimersByTime(3_000);
    expect(socket.disconnect).toHaveBeenCalled();
  });
});
