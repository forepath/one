import { readFileSync } from 'fs';

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { BaseEnvironment } from '@forepath/shared/frontend/util-configuration';
import { provideNgcCookieConsent } from 'ngx-cookieconsent';

import { CookieConsentComponent } from './cookie-consent/cookie-consent.component';
import { createCookieConsentConfig } from './cookie-consent.config';
import { CookieSettingsLinkComponent } from './cookie-settings-link/cookie-settings-link.component';

const environment = {
  cookieConsent: { enabled: true, domain: '', urls: { privacyPolicy: 'https://example.com/privacy', terms: '' } },
} as BaseEnvironment;

@Component({
  imports: [CookieConsentComponent, CookieSettingsLinkComponent],
  template: `<framework-cookie-consent /><framework-cookie-settings-link />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {}

// Runs against the real `cookieconsent` script, as the apps load it.
describe('cookie consent', () => {
  const win = window as unknown as { cookieconsent?: unknown; dataLayer?: Array<{ event: string }> };
  let library: unknown;
  let fixture: ComponentFixture<HostComponent>;
  const prompt = () => document.querySelector<HTMLElement>('.cc-window');
  const isOpen = () => prompt()?.style.display === '' && !prompt()?.classList.contains('cc-invisible');
  const answer = (choice: 'allow' | 'deny') => prompt()?.querySelector<HTMLElement>(`.cc-${choice}`)?.click();
  const link = () => fixture.nativeElement.querySelector('framework-cookie-settings-link button') as HTMLButtonElement;
  const events = () => win.dataLayer?.map(({ event }) => event);

  function start(): void {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideNgcCookieConsent(createCookieConsentConfig(environment))],
    });
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
  }

  beforeAll(() => {
    window.eval(readFileSync(require.resolve('cookieconsent/build/cookieconsent.min.js'), 'utf8'));
    library = win.cookieconsent;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    win.cookieconsent = library;
    win.dataLayer = [];
    document.cookie = 'cookieconsent_status=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  afterEach(() => {
    jest.useRealTimers();
    document.body.replaceChildren();
  });

  it('asks new visitors without reporting a choice', () => {
    start();
    jest.advanceTimersByTime(500);

    expect(isOpen()).toBe(true);
    expect(events()).toEqual([]);
  });

  it('shows no floating button after the answer', () => {
    start();
    jest.advanceTimersByTime(500);
    answer('allow');

    expect(isOpen()).toBe(false);
    expect(document.querySelector('.cc-revoke')).toBeNull();
    expect(document.querySelector<HTMLElement>('body > span')?.hidden).toBe(true);
    expect(events()).toEqual(['consent_given']);
  });

  it('keeps the choice when the link reopens the prompt, and moves the focus there and back', () => {
    document.cookie = 'cookieconsent_status=allow; path=/';
    start();
    jest.advanceTimersByTime(500);
    expect(isOpen()).toBe(false);

    link().click();
    jest.advanceTimersByTime(100);

    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(prompt());
    expect(document.cookie).toContain('cookieconsent_status=allow');
    expect(events()).toEqual(['consent_given']);

    answer('allow');

    expect(document.activeElement).toBe(link());
    expect(events()).toEqual(['consent_given', 'consent_given']);
  });

  it('reports a revocation only when an accepting visitor declines', () => {
    document.cookie = 'cookieconsent_status=allow; path=/';
    start();
    jest.advanceTimersByTime(500);
    link().click();
    jest.advanceTimersByTime(100);
    answer('deny');

    expect(events()).toEqual(['consent_given', 'consent_revoked', 'consent_denied']);
    expect(document.cookie).toContain('cookieconsent_status=deny');

    jest.advanceTimersByTime(1500);
    link().click();
    jest.advanceTimersByTime(100);
    answer('deny');

    expect(events()).toEqual(['consent_given', 'consent_revoked', 'consent_denied', 'consent_denied']);
  });

  it.each([
    ['', true, []],
    ['deny', false, ['consent_denied']],
  ])('works when the script loads late (saved choice "%s")', (saved, open, expected) => {
    document.cookie = `cookieconsent_status=${saved}; path=/`;
    delete win.cookieconsent;
    start();
    jest.advanceTimersByTime(500);
    expect(() => link().click()).not.toThrow();
    expect(prompt()).toBeNull();

    win.cookieconsent = library;
    jest.advanceTimersByTime(100);

    expect(isOpen()).toBe(open);
    expect(events()).toEqual(expected);

    link().click();
    jest.advanceTimersByTime(100);
    expect(isOpen()).toBe(true);
    expect(document.querySelectorAll('.cc-window')).toHaveLength(1);
  });

  it('uses real, labelled buttons', () => {
    start();
    const buttons = Array.from(prompt()?.querySelectorAll('button') ?? []);

    expect(buttons.map((button) => [button.type, button.textContent])).toEqual([
      ['button', 'Decline'],
      ['button', 'Accept'],
    ]);
    expect(prompt()?.getAttribute('aria-label')).toBe('Cookie Settings');
    expect(prompt()?.querySelector('a')?.getAttribute('href')).toBe('https://example.com/privacy');
  });

  it('renders no link in apps without a cookie prompt', () => {
    TestBed.configureTestingModule({ imports: [CookieSettingsLinkComponent] });
    const element = TestBed.createComponent(CookieSettingsLinkComponent);

    element.detectChanges();

    expect(element.nativeElement.querySelector('button')).toBeNull();
    expect(element.nativeElement.style.display).toBe('none');
  });
});
