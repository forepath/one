import { TestBed } from '@angular/core/testing';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { Subject } from 'rxjs';

import { FrameUrlStore } from './frame-url.store';

describe('FrameUrlStore', () => {
  it('follows finished navigations', () => {
    const router = { url: '/dashboard', events: new Subject<unknown>() };

    TestBed.configureTestingModule({ providers: [FrameUrlStore, { provide: Router, useValue: router }] });
    const service = TestBed.inject(FrameUrlStore);
    const opened = jest.fn();

    service.opened$.subscribe(opened);
    router.url = '/offers';
    router.events.next(new NavigationStart(1, '/offers'));
    expect(service.url()).toBe('/dashboard');

    router.events.next(new NavigationEnd(1, '/offers', '/offers'));
    expect(service.url()).toBe('/offers');
    expect(opened).toHaveBeenCalledWith('/offers');
  });
});
