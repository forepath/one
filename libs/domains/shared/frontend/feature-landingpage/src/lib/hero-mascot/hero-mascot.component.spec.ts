import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { Subject } from 'rxjs';

import { SharedHeroMascotComponent } from './hero-mascot.component';

@Component({
  imports: [SharedHeroMascotComponent],
  template: `<footer><shared-hero-mascot brand="spirde" pose="peek" /></footer>`,
})
class FooterComponent {}

describe('SharedHeroMascotComponent in a footer', () => {
  const events = new Subject<unknown>();
  const matchMedia = window.matchMedia;
  let now = 0;
  let scrolledTo: number[];
  let frames: FrameRequestCallback[];
  let footer: HTMLElement;
  const enterFooter = () => {
    footer.dispatchEvent(new Event('pointerenter'));
    frames.splice(0).forEach((frame) => frame(now));
  };

  beforeEach(async () => {
    now = 10_000;
    scrolledTo = [];
    frames = [];
    window.matchMedia = ((query: string) => ({
      matches: query === '(hover: hover)',
    })) as unknown as typeof window.matchMedia;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => frames.push(frame));
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      frames = [];
    });
    Object.defineProperty(document.documentElement, 'scrollTop', {
      configurable: true,
      get: () => 0,
      set: (top: number) => scrolledTo.push(top),
    });
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events } }] });

    const fixture = TestBed.createComponent(FooterComponent);

    fixture.detectChanges();
    await fixture.whenStable();
    footer = fixture.nativeElement.querySelector('footer');
    frames = [];
  });

  afterEach(() => {
    jest.restoreAllMocks();
    window.matchMedia = matchMedia;
    Reflect.deleteProperty(document.documentElement, 'scrollTop');
  });

  it('keeps a reader at the bottom while the footer grows', () => {
    enterFooter();

    expect(scrolledTo).toHaveLength(1);
  });

  it('leaves the scroll alone when a navigation slides the footer under the pointer', () => {
    events.next(new NavigationStart(1, '/contact'));
    now += 50;
    events.next(new NavigationEnd(1, '/contact', '/contact'));
    now += 50;
    enterFooter();

    expect(scrolledTo).toHaveLength(0);

    now += 1000;
    enterFooter();

    expect(scrolledTo).toHaveLength(1);
  });

  it('stops following when a navigation starts', () => {
    enterFooter();
    scrolledTo = [];
    events.next(new NavigationStart(1, '/contact'));
    frames.splice(0).forEach((frame) => frame(now));

    expect(scrolledTo).toHaveLength(0);
  });
});
